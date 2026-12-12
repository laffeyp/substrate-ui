// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/write.ts
// Sprint 717 (connection refactor, stage 5): the file service's write group, the one route that
// changes a file.
//
//   PUT /api/session/<id>/file?path=<rel>   `daemon/workspace/routes_write.py`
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
//   5. writes the bytes to a temporary file beside the target (`.substrate-write-<8 random
//      characters>`, mode 0600, as `tempfile.mkstemp` makes it), puts the edit on the record, and
//      only then renames the temporary file over the target. A record that cannot take the edit
//      leaves the file as it was;
//   6. answers 200, and traces FILE_WRITTEN.
//
// The record is the daemon's. A save's FileWritten reaches it through `POST
// /api/session/<id>/file/written` (`daemon/workspace/routes_write.py` `session_file_written`, which
// calls the function the daemon's own write calls), asked from here with the file's old and new
// text, and the daemon answers `{ written, seq }`. The order of 5 is kept: the daemon is asked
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
//   - once the daemon has answered that the edit is on the record, the rename is made whatever the
//     caller has done meanwhile: a cancel (the pane or window closed, a deadline passed) before
//     that point removes the temporary file, one after it does not stop the write, which is
//     reported and whose answer the caller no longer hears. A rename that fails then (the folder
//     became read-only) is a 500 here, with the temporary file removed: the record holds the edit
//     and the file does not, as when the daemon's `os.replace` raised.
//
// What a write changes on the file system is what the daemon's changes: the temporary file's mode
// 0600 becomes the target's (the daemon's `mkstemp` and `os.replace` do this to a file saved from
// the editor, an executable's permission bits included; WORKING_AGREEMENT.md, "Node 24.22.0: the
// write (sprint 717)").

import { createHash, randomInt } from "node:crypto";
import { isUtf8 } from "node:buffer";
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
} from "../signals.gen";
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

/** What a write that succeeded reports to the trace, as the daemon wrote it. */
export type WriteReport = {
  name: Signal.FILE_WRITTEN;
  payload: SignalPayloads[Signal.FILE_WRITTEN];
};

/** A write's answer: its body, and the tag the daemon wrote with it. An answer the daemon gave for
 *  the record (a refusal or a fault) has a `status`, its reason phrase, and no tag, the daemon
 *  having written its own. `status` is 200 when absent. */
export interface WriteAnswer {
  body: string;
  report: WriteReport | null;
  status?: number;
  statusText?: string;
}

/** The edit a save puts on the record: `server.py` `FileWritten(path, old_text, new_text, view)`.
 */
export interface RecordEdit {
  path: string;
  old_text: string | null;
  new_text: string;
  view: string;
}

/** What the daemon said to the ask to put an edit on the record. */
export type RecordAppend =
  | { kind: "appended"; written: FileWrittenWritten; seq: number | null }
  | { kind: "answered"; status: number; statusText: string; body: string }
  | { kind: "unknown" };

/** Puts an edit on the session's record. Not cancelled by the write's own signal: an ask that was
 * sent is answered. */
export type RecordAppender = (session: string, edit: RecordEdit) => Promise<RecordAppend>;

/** How long the daemon has to answer the ask for the record: the files family's deadline
 *  (`web/transport/route_family.ts`, 120 s). The daemon's own wait for a busy record is 30 s
 *  (`SessionRegistry.append_event`), which it answers as a 503 before this passes. */
export const APPEND_DEADLINE_MS = 120_000;

/** The ask for the record, as the daemon answers it: `{ written, seq }`, where `written` is one of
 * the vocabulary's and `seq` a whole number or null. */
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
  } catch {
    /* not JSON */
  }
  return { kind: "unknown" };
}

/** An appender over a connection to the daemon (`DaemonRequests`, the window host's own: Node
 *  `http` over `daemon.sock`). The connection is made on the first save, so a service host that is
 *  never asked to write holds none. */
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

// ── the body
// ──────────────────────────────────────────────────────────────────────────────────────

/** `daemon/text_forms.py` WRITE_CODECS. */
const CODECS = ["utf-8", "utf-8-bom", "utf-16", "latin-1"] as const;
type Codec = (typeof CODECS)[number];

/** What the body asks: the text, the encoding it is saved in, the hash the file must still have
 * (when it names one) and the view that saved it. */
interface Save {
  text: string;
  encoding: Codec;
  base: unknown;
  view: string;
}

/** A UTF-16 unit of a surrogate pair with no other half: Python cannot encode such a text, and the
 * daemon's 400 is its to give. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** `str(body.get(name) or fallback)` for a field that is text, nothing or null: a string is itself
 *  (an empty one is the fallback); a value of another type is Python's `str()` of it, which the
 *  host does not write. */
function textField(value: unknown, fallback: string): string {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "string")
    throw new Unsupported("a body field of a type the host does not read as Python does");
  return value === "" ? fallback : value;
}

/** The body as `session_file_write` reads it, or null for one the daemon refuses with a 400. */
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

// ── the bytes
// ─────────────────────────────────────────────────────────────────────────────────────

const strictUtf8 = (data: Buffer): string | null => (isUtf8(data) ? data.toString("utf8") : null);

/** UTF-16 as Python's `utf-16` reads it: the mark picks the byte order and is not part of the text;
 * with no mark, little-endian; null for an odd byte or a lone surrogate. */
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

/** `decode_as`: the file's bytes read in the encoding named, strictly, or null where Python raises
 *  (`UnicodeDecodeError`). A UTF-8 mark and a UTF-16 mark are not part of the text; a UTF-16 file
 *  with no mark is read little-endian, as Python's `utf-16` reads it on this machine. */
export const decodeAs = (data: Buffer, encoding: Codec): string | null => DECODERS[encoding](data);

/** UTF-16 with its mark, in the byte order of the old file's mark (little-endian for a file with
 * none). */
function utf16WithMark(text: string, old: Buffer): Buffer {
  const big = old.length >= 2 && old[0] === 0xfe && old[1] === 0xff;
  const units = Buffer.from(text, "utf16le");
  return Buffer.concat([
    Buffer.from(big ? [0xfe, 0xff] : [0xff, 0xfe]),
    big ? units.swap16() : units,
  ]);
}

/** Latin-1, one byte a character; null for a character it cannot hold. */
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

/** `encode_as`: the text in the encoding named: UTF-8 with its mark; UTF-16 with its mark in the
 *  old file's byte order (little-endian for a new file); Latin-1 one byte a character, so a file
 *  that is not text saves byte for byte. Null where Python raises (`UnicodeEncodeError`: a
 *  character Latin-1 cannot hold). */
export const encodeAs = (text: string, encoding: Codec, old: Buffer): Buffer | null =>
  ENCODERS[encoding](text, old);

/** `written_encoding`: FILE_WRITTEN's name for a save; a Latin-1 save of a file that is not text (a
 *  NUL byte in its first 8 KiB, before the save or, for a new file, after it) is `bytes`. `data` is
 *  the old file's bytes, or the new bytes for a new file. */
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

// ── where it goes
// ─────────────────────────────────────────────────────────────────────────────────

/** A file the save may replace: its resolved path, its folder, and whether it exists. */
interface Place {
  target: string;
  folder: string;
  exists: boolean;
}

/** `workspace_target` and the daemon's checks of the folder and the file: where `rel` leads inside
 *  the resolved folder `base`, or null when the daemon refuses it (outside the workspace, a folder,
 *  a folder that does not exist) or the host cannot be sure it reads the path as the daemon does
 *  (the resolved path must be the path `realpath` gives, for the file and for its folder). */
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
  if (info === null) return { target, folder, exists: false };
  if (!info.isFile() || (await realpath(target).catch(() => null)) !== target) return null;
  return { target, folder, exists: true };
}

/** `tempfile.mkstemp`'s eight characters. */
const TEMP_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789_";
const tempSuffix = (): string =>
  Array.from({ length: 8 }, () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]).join("");

/** The temporary file beside the target, created exclusively with mode 0600 (`mkstemp`) and holding
 *  `bytes`; its path, or null when it could not be made whole (no space, a folder that cannot be
 *  written): nothing is left behind. */
async function tempFileWith(folder: string, bytes: Buffer): Promise<string | null> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const tmp = path.join(folder, `${WRITE_TEMP_PREFIX}${tempSuffix()}`);
    let handle: FileHandle;
    try {
      handle = await open(tmp, "wx", 0o600);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") continue;
      return null;
    }
    try {
      await handle.writeFile(bytes);
      await handle.close();
      return tmp;
    } catch {
      await handle.close().catch(() => undefined);
      await unlink(tmp).catch(() => undefined);
      return null;
    }
  }
  return null;
}

const dropTemp = (tmp: string): Promise<void> => unlink(tmp).catch(() => undefined);

/** What the file and the body say together: the old bytes and text (null for a new file) once
 *  `base_sha256` and the encoding are checked, or null when the daemon refuses (409). */
async function oldFile(
  place: Place,
  save: Save,
): Promise<{ data: Buffer; text: string | null } | null> {
  if (!place.exists) return { data: Buffer.alloc(0), text: null };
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

/** The 500 answer for a write whose record entry is made and whose file could not be renamed into
 * place. */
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

/** What a save needs before anything is written: where it goes, the old file and the bytes to
 * write. Null for whatever the daemon refuses. */
interface Prepared {
  place: Place;
  old: { data: Buffer; text: string | null };
  save: Save;
  bytes: Buffer;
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

/** The answer of a save whose edit is on the record and whose file is in place, and the tag the
 * daemon writes with it. */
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

/** `session_file_write` for a resolved workspace folder: the save in `bodyText` at `rel`, or null
 *  for whatever the daemon is to answer (every refusal, and a record that did not answer). `signal`
 *  is the caller's cancel: it stops a write that has not asked for the record yet, and no later
 *  one. */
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
  const tmp = await tempFileWith(made.place.folder, made.bytes);
  if (tmp === null) return null;
  if (signal.aborted) {
    await dropTemp(tmp);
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
    await dropTemp(tmp);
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
    await rename(tmp, made.place.target);
  } catch (err) {
    await dropTemp(tmp);
    return failedRename(err);
  }
  return writeResult(made, relPath, session, appended);
}
