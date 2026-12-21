// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// src/service_host/write.ts
// Sprint 717 (connection refactor, stage 5): the file service's write group, the one route that
// changes a file.
//
//   PUT /api/session/<id>/file?path=<rel>   `backend/workspace/routes_write.py`
//                                           `session_file_write`: body `{ text, encoding?,
//                                           base_sha256?, view? }`. The text is written
//        to the workspace file in the file's own encoding, whole or not at all; the edit goes on
//        the session's record as the kernel's FileWritten; the answer is `{ path, size, sha256,
//        written, seq }`.
//
// What the daemon does, in order, and what this file does the same:
//   1. reads the body (a file of any size: no cap on the PUT route), refuses one with no `text`
//      string or an `encoding` outside utf-8, utf-8-bom, utf-16, latin-1 (400);
//   2. resolves the path inside the workspace, links followed (400 outside it, or a folder); the
//      folder it lies in must exist (404);
//   3. when the file exists: `base_sha256`, when the body names one, must be the hash of the bytes
//      there (409), and the bytes must read in the named encoding (409: a Latin-1 file saved as
//      utf-8 is refused, a binary file saved as latin-1 is byte for byte);
//   4. encodes the text (400 when the encoding cannot hold a character);
//   5. writes the bytes to a temporary file beside the target, puts the edit on the record, and
//      only then renames the temporary file over the target. A record that cannot take the edit
//      leaves the file as it was;
//   6. answers 200, and traces FILE_WRITTEN.
//
// The record is the daemon's. A save's FileWritten reaches it through `POST
// /api/session/<id>/file/written` (`backend/workspace/routes_write.py` `session_file_written`,
// which calls the function the daemon's own write calls), asked from here with the file's old and
// new text, and the daemon answers `{ written, seq }`. The order of 5 is kept: the daemon is asked
// after the temporary file is whole and before the target changes.
//
// The host answers only what it can answer as the daemon does, and a write is answered only when
// nothing is left half done:
//   - everything the daemon refuses (steps 1 to 4, and a temporary file that cannot be made or
//     written) is refused here before anything on disk or on the record has changed: the answer is
//     `null`, and the window host asks the daemon, which refuses it with its own text, status and
//     API_REFUSED. A form the host cannot read as Python does (`Unsupported`: a `\ud800` escape, a
//     number past msgspec's reading, a `view` or `encoding` that is not text) is the same;
//   - the daemon's own answer to the ask for the record (its 503 when the record stayed busy, a 404
//     for a session deleted meanwhile, a 500 for a fault) is the write's answer, status and text
//     unchanged, with the temporary file removed and the target untouched, as when the daemon's
//     route met the same failure;
//   - a daemon that does not answer at all (the socket failed, the answer is not `{ written, seq
//     }`) leaves it unknown whether the edit is on the record: the temporary file is removed, the
//     target is untouched, and the answer is `null`. The daemon is asked to do the write itself, as
//     for a read; it is gone, so it fails the same way, or it is back and writes;
//   - once the daemon acknowledges the edit, the host can finish the write even if the caller
//     has cancelled. A rename failure returns 500 and removes the temporary file.
//
// The host keeps an existing target's temporary file private through the append, then applies
// the original permission bits before rename. A new file starts at 0666 filtered by the umask.
// Immediately before rename the host checks the target against its prepared state. A stale
// target returns 409 even if the edit reached the record. A change between the final check and
// rename can still be overwritten.

import { createHash, randomInt } from "node:crypto";
import { isUtf8 } from "node:buffer";
import { constants } from "node:fs";
import {
  lstat,
  open,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
  type FileHandle,
} from "node:fs/promises";
import * as path from "node:path";
import {
  FileWrittenEncoding,
  FileWrittenWritten,
  Signal,
  type SignalPayloads,
} from "../shared/signals.gen";
import { DaemonRequests } from "../window_host/requests";
import {
  BINARY_SNIFF,
  Unsupported,
  WRITE_TEMP_PREFIX,
  checked,
  decodeWide,
  hasUtf8Mark,
  jsonText,
  readJsonBody,
  resolveWithin,
} from "./daemon_forms";

export type WriteReport = {
  name: Signal.FILE_WRITTEN;
  payload: SignalPayloads[Signal.FILE_WRITTEN];
};

export interface WriteAnswer {
  body: string;
  report: WriteReport | null;
  status?: number;
  statusText?: string;
}

export interface RecordEdit {
  path: string;
  old_text: string | null;
  new_text: string;
  view: string;
}

export type RecordAppend =
  | { kind: "appended"; written: FileWrittenWritten; seq: number | null }
  | { kind: "answered"; status: number; statusText: string; body: string }
  | { kind: "unknown" };

export type RecordAppender = (session: string, edit: RecordEdit) => Promise<RecordAppend>;

export const APPEND_DEADLINE_MS = 120_000;

function appendOf(result: Awaited<ReturnType<DaemonRequests["request"]>>): RecordAppend {
  if (result.kind !== "response") return { kind: "unknown" };
  const text = result.body.toString("utf8");
  if (result.status !== 200)
    return { kind: "answered", status: result.status, statusText: result.statusText, body: text };
  try {
    const { written, seq } = JSON.parse(text) as { written?: unknown; seq?: unknown };
    const known = Object.values<unknown>(FileWrittenWritten).includes(written);
    if (
      known &&
      (seq === null || (typeof seq === "number" && Number.isSafeInteger(seq) && seq >= 0))
    )
      return { kind: "appended", written: written as FileWrittenWritten, seq };
  } catch {}
  return { kind: "unknown" };
}

export function daemonAppender(
  connect: () => Pick<DaemonRequests, "request"> = () => new DaemonRequests(),
): RecordAppender {
  let daemon: Pick<DaemonRequests, "request"> | null = null;
  return async (session, edit) => {
    daemon ??= connect();
    const result = await daemon.request({
      path: `/api/session/${encodeURIComponent(session)}/file/written`,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(edit),
      deadlineMs: APPEND_DEADLINE_MS,
    });
    return appendOf(result);
  };
}

const CODECS = ["utf-8", "utf-8-bom", "utf-16", "latin-1"] as const;
type Codec = (typeof CODECS)[number];

interface Save {
  text: string;
  encoding: Codec;
  base: unknown;
  view: string;
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function textField(value: unknown, fallback: string): string {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "string")
    throw new Unsupported("a body field of a type the host does not read as Python does");
  return value === "" ? fallback : value;
}

function readSave(bodyText: string): Save | null {
  const { body } = readJsonBody(bodyText);
  const { text } = body;
  if (typeof text !== "string" || LONE_SURROGATE.test(text)) return null;
  const view = textField(body.view, "editor");
  const encoding = textField(body.encoding, "utf-8");
  return (CODECS as readonly string[]).includes(encoding)
    ? { text, encoding: encoding as Codec, base: body.base_sha256, view }
    : null;
}

const strictUtf8 = (data: Buffer): string | null => (isUtf8(data) ? data.toString("utf8") : null);

function strictUtf16(data: Buffer): string | null {
  const big = data.length >= 2 && data[0] === 0xfe && data[1] === 0xff;
  const marked = big || (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe);
  const read = decodeWide(marked ? data.subarray(2) : data, big);
  return read.clean ? read.text : null;
}

const DECODERS: Record<Codec, (data: Buffer) => string | null> = {
  "latin-1": (data) => data.toString("latin1"),
  "utf-8": strictUtf8,
  "utf-8-bom": (data) => strictUtf8(hasUtf8Mark(data) ? data.subarray(3) : data),
  "utf-16": strictUtf16,
};

export const decodeAs = (data: Buffer, encoding: Codec): string | null => DECODERS[encoding](data);

function utf16WithMark(text: string, old: Buffer): Buffer {
  const big = old.length >= 2 && old[0] === 0xfe && old[1] === 0xff;
  const units = Buffer.from(text, "utf16le");
  return Buffer.concat([
    Buffer.from(big ? [0xfe, 0xff] : [0xff, 0xfe]),
    big ? units.swap16() : units,
  ]);
}

function latin1Bytes(text: string): Buffer | null {
  for (let at = 0; at < text.length; at += 1) if (text.charCodeAt(at) > 0xff) return null;
  return Buffer.from(text, "latin1");
}

const ENCODERS: Record<Codec, (text: string, old: Buffer) => Buffer | null> = {
  "utf-8": (text) => Buffer.from(text, "utf8"),
  "utf-8-bom": (text) =>
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]),
  "utf-16": utf16WithMark,
  "latin-1": latin1Bytes,
};

export const encodeAs = (text: string, encoding: Codec, old: Buffer): Buffer | null =>
  ENCODERS[encoding](text, old);

function writtenEncoding(encoding: Codec, data: Buffer): FileWrittenEncoding {
  if (encoding === "latin-1")
    return data.subarray(0, BINARY_SNIFF).includes(0)
      ? FileWrittenEncoding.BYTES
      : FileWrittenEncoding.LATIN1;
  return {
    "utf-8": FileWrittenEncoding.UTF8,
    "utf-8-bom": FileWrittenEncoding.UTF8_BOM,
    "utf-16": FileWrittenEncoding.UTF16,
  }[encoding];
}

interface Place {
  target: string;
  folder: string;
  mode: number | null;
}

async function placeOf(base: string, rel: string): Promise<Place | null> {
  const target = await resolveWithin(base, checked(rel));
  if (target === null || target === base) return null;
  const folder = path.dirname(target);
  const folderInfo = await stat(folder).catch(() => null);
  if (
    folderInfo === null ||
    !folderInfo.isDirectory() ||
    (await realpath(folder).catch(() => null)) !== folder
  )
    return null;
  const info = await lstat(target).catch(() => null);
  if (info === null) return { target, folder, mode: null };
  if (!info.isFile() || (await realpath(target).catch(() => null)) !== target) return null;
  return { target, folder, mode: info.mode & 0o777 };
}

const TEMP_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789_";
const tempSuffix = (): string =>
  Array.from({ length: 8 }, () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]).join("");

interface TemporaryFile {
  path: string;
  handle: FileHandle;
}

async function tempFileWith(place: Place, bytes: Buffer): Promise<TemporaryFile | null> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const temporaryPath = path.join(place.folder, `${WRITE_TEMP_PREFIX}${tempSuffix()}`);
    let handle: FileHandle;
    try {
      handle = await open(temporaryPath, "wx", place.mode === null ? 0o666 : 0o600);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") continue;
      return null;
    }
    try {
      await handle.writeFile(bytes);
      return { path: temporaryPath, handle };
    } catch {
      await dropTemporaryFile({ path: temporaryPath, handle });
      return null;
    }
  }
  return null;
}

async function dropTemporaryFile(temporary: TemporaryFile): Promise<void> {
  await temporary.handle.close().catch(() => undefined);
  await unlink(temporary.path).catch(() => undefined);
}

async function oldFile(
  place: Place,
  save: Save,
): Promise<{ data: Buffer; text: string | null } | null> {
  if (place.mode === null) return { data: Buffer.alloc(0), text: null };
  const data = await readFile(place.target).catch(() => null);
  if (data === null) return null;
  const { base } = save;
  if (
    base !== undefined &&
    base !== null &&
    base !== createHash("sha256").update(data).digest("hex")
  )
    return null;
  const text = decodeAs(data, save.encoding);
  return text === null ? null : { data, text };
}

function failedRename(err: unknown): WriteAnswer {
  const code = (err as NodeJS.ErrnoException).code ?? "Error";
  return {
    body: jsonText({
      error: `the file could not be put in place after its edit reached the record: ${code}`,
    }),
    report: null,
    status: 500,
    statusText: "Internal Server Error",
  };
}

function staleWrite(written: FileWrittenWritten): WriteAnswer {
  const error =
    written === FileWrittenWritten.OFF_RECORD
      ? "the file changed while the save was pending off the record"
      : "the file changed while the save was pending. Its edit reached the record";
  return { body: jsonText({ error }), report: null, status: 409, statusText: "Conflict" };
}

interface Prepared {
  place: Place;
  old: { data: Buffer; text: string | null };
  save: Save;
  bytes: Buffer;
}

async function targetUnchanged({ place, old }: Prepared): Promise<boolean> {
  try {
    if (place.mode === null) {
      await lstat(place.target);
      return false;
    }
    const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
    const target = await open(place.target, flags);
    try {
      return (await target.stat()).isFile() && (await target.readFile()).equals(old.data);
    } finally {
      await target.close();
    }
  } catch (error) {
    return place.mode === null && (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

async function prepare(base: string, rel: string, bodyText: string): Promise<Prepared | null> {
  const save = readSave(bodyText);
  const place = save === null ? null : await placeOf(base, rel);
  const old = save === null || place === null ? null : await oldFile(place, save);
  const bytes = save === null || old === null ? null : encodeAs(save.text, save.encoding, old.data);
  return save === null || place === null || old === null || bytes === null
    ? null
    : { place, old, save, bytes };
}

function writeResult(
  made: Prepared,
  relPath: string,
  session: string,
  put: { written: FileWrittenWritten; seq: number | null },
): WriteAnswer {
  const { old, save, bytes } = made;
  const encoding = writtenEncoding(save.encoding, old.data.length > 0 ? old.data : bytes);
  const payload = {
    session_id: session,
    bytes: bytes.length,
    created: old.text === null,
    written: put.written,
    seq: put.seq,
    encoding,
  };
  const body = jsonText({
    path: relPath,
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    written: put.written,
    seq: put.seq,
  });
  return { body, report: { name: Signal.FILE_WRITTEN, payload } };
}

export async function writeInWorkspace(
  base: string,
  rel: string,
  bodyText: string,
  session: string,
  append: RecordAppender,
  signal: AbortSignal,
): Promise<WriteAnswer | null> {
  const made = await prepare(base, rel, bodyText);
  if (made === null) return null;
  const temporary = await tempFileWith(made.place, made.bytes);
  if (temporary === null) return null;
  if (signal.aborted) {
    await dropTemporaryFile(temporary);
    return null;
  }
  const relPath = made.place.target.slice(base === "/" ? 1 : base.length + 1);
  const appended = await append(session, {
    path: relPath,
    old_text: made.old.text,
    new_text: made.save.text,
    view: made.save.view,
  }).catch((): RecordAppend => ({ kind: "unknown" }));
  if (appended.kind !== "appended") {
    await dropTemporaryFile(temporary);
    return appended.kind === "unknown"
      ? null
      : {
          body: appended.body,
          report: null,
          status: appended.status,
          statusText: appended.statusText,
        };
  }
  try {
    if (made.place.mode !== null) await temporary.handle.chmod(made.place.mode);
    await temporary.handle.close();
    if (!(await targetUnchanged(made))) {
      await unlink(temporary.path).catch(() => undefined);
      return staleWrite(appended.written);
    }
    await rename(temporary.path, made.place.target);
  } catch (err) {
    await dropTemporaryFile(temporary);
    return failedRename(err);
  }
  return writeResult(made, relPath, session, appended);
}
