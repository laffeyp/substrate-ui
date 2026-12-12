// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/files.ts
// Sprint 712 (connection refactor, stage 5): the file service in the service host. The first route
// group is the watch.
//
// A window host asks for a workspace's watch over its link to this host (main makes one
// MessageChannelMain per window, sprint 712). The host answers with the bytes of the
// Server-Sent-Events body `daemon/workspace/routes_read.py` `session_files_watch` writes, so the
// window host reads them with the parser it reads the daemon's stream with, and the page's
// `EventSource` cannot tell the two apart:
//   event: ready\ndata: {"files":N,"truncated":B}\n\n     once, first: the file count of the first
//   snapshot and whether the walk stopped at the cap
//   data: {"changes":[{"path":P,"change":C}, ...]}\n\n    each time the workspace changed: C is
//   created, modified or deleted; sorted by path
//   : ping\n\n                                            after 15 s with nothing written
//
// One `fs.watch` per workspace, shared by every window that watches it. Node 24.22.0's `fs.watch`
// takes `recursive: true` on macOS (FSEvents for a directory; the Node `fs` documentation,
// "Availability", and its history: Linux added in v19.1.0). It reports a name, not what happened to
// it, so an event only says a walk is due: the walk is the daemon's (`_workspace_snapshot`: each
// file's modified nanoseconds and size, links listed as files and not followed, `.git` folders and
// `.substrate-write-*` files left out, cut at 20,000 files), and a subscriber's changes are the
// difference between its last snapshot and the new one (`_workspace_changes`). The daemon found
// changes by walking every 0.5 s whether or not anything moved; here a walk follows an event,
// `SETTLE_MS` after the first of a burst. Events read by the ignore rules of the daemon's walk (a
// path under `.git`, a `.substrate-write-*` name) start no walk.
//
// What the host does not do yet: it answers a workspace only by the absolute path the window host
// names. A session the daemon does not know, a session with no workspace and a workspace that is
// not a folder are the daemon's answers (they carry its refusal text and its trace); the host
// answers `refused` and the window host asks the daemon, which still routes the watch until
// stage 9.
//
// The host's trace: FILES_WATCH_OPENED when a subscriber's ready is sent, FILES_WATCH_CLOSED when
// it ends, as the daemon wrote them. The host cannot write the trace (main does, until stage 8), so
// it reports each to main, which writes it (`report`).
//
// Sprint 713: the read group. `GET /api/session/<id>/file`, `/lines` and `/bytes` are answered here
// with the daemon's exact JSON (`daemon/workspace/read.py` `workspace_read`, `workspace_lines`,
// `workspace_bytes`; the daemon's `msgspec.json.encode` writes no spaces, and a Python float keeps
// its `.0`). The window host sends `{ op: "read", id, route, session, root, query }`: `root` is the
// session's workspace from the daemon's manifest and `query` is the request's query string, read as
// Python's `parse_qs` reads it. The host answers only a read that succeeds. Everything the daemon
// refuses (an unknown session, a path outside the workspace or not a file, a number that is
// negative or not a number, a file the host cannot read) it answers `refused`, and the window host
// asks the daemon, which gives the refusal its own text, its status and its API_REFUSED or
// SERVER_FAULTED tag. Each success reports FILE_READ, FILE_LINES_READ or FILE_BYTES_READ, as the
// daemon wrote them. The answer's head has the daemon's `Content-Type`, `Content-Length` and
// `Cache-Control`; its `Server` and `Date` lines are the daemon's own software and clock, which
// nothing reads, and are left out.
//
// Sprint 715: the diff group (`GET /api/session/<id>/diff`, with `?path=` one file's hunks) rides
// the same `read` op with route `diff` and is answered by `git.ts`, the one group that runs git. A
// `cancel` for a read aborts it (the runs of git it has started are killed); the other groups never
// look at the signal.
//
// Sprint 716: the search group (`GET /api/session/<id>/search`, `POST …/search` with a JSON body
// and `POST …/search/replace`) rides the same `read` op with route `search` and `replace` and a
// `body` (the request's body as the page sent it, a string with no size cap: the daemon refuses a
// body over 4 MiB with a 413 and the port carries any size). It is answered by `search.ts`. Sprint
// 718: the search and the replace run in a Worker thread (`search.ts` `SearchWorkers`, entry
// `search_worker.ts`), not on this loop: a pattern that backtracks without end holds the thread it
// runs on, and this loop serves every window's watch and reads. The reader below hands the Worker
// the job unparsed and awaits it; the `cancel` that aborts a read ends the Worker's thread.
// `FileServiceOptions.searchRunner` names another runner (a harness plants the loop's own).
//
// Sprint 717: the write group (`PUT /api/session/<id>/file`) rides the same `read` op with route
// `write`, the request's query (`path=`) and its body (the save, a string of any size) and is
// answered by `write.ts`, the one group that changes a file. The service host writes the file and
// asks the daemon, which owns the record, to put the edit on it (`FileServiceOptions.appender`,
// `POST /api/session/<id>/file/written`). Its answer carries a status when it is the daemon's own
// refusal of that ask (a busy record is a 503).
//
// Sprint 714: the listing group (`GET /api/session/<id>/files`, `/files/list`, `/files/find`) rides
// the same `read` op with route `files`, `list` and `find` and is answered by `listing.ts`; this
// file only routes to it (`readers`). What both groups share, the daemon's own forms (JSON text, a
// Python float, `Path.resolve`, code-point order), is in `daemon_forms.ts`, which imports nothing
// from here or from `listing.ts`.

import { createHash } from "node:crypto";
import * as fs from "node:fs";
import {
  lstat,
  open as openFile,
  readdir,
  readFile,
  realpath,
  stat,
  type FileHandle,
} from "node:fs/promises";
import * as path from "node:path";
import { FileReadEncoding, Signal, type SignalPayloads } from "../signals.gen";
import {
  PyFloat,
  WRITE_TEMP_PREFIX,
  byCodePoint,
  decodeAny,
  decodeWide,
  hasUtf8Mark,
  jsonText,
  modifiedSeconds,
  resolveInside,
  type DecodedName,
} from "./daemon_forms";
import { readDiff, type DiffReport } from "./git";
import { findNames, listAll, listFolder, type ListingReport } from "./listing";
import { searchWorkers, type SearchReport, type SearchRunner } from "./search";
import { daemonAppender, writeInWorkspace, type RecordAppender, type WriteReport } from "./write";

/** `daemon/workspace/routes_read.py` WATCH_MAX_FILES: a walk stops at this many files and says so.
 */
export const WATCH_MAX_FILES = 20_000;
/** `daemon/workspace/routes_read.py` `session_files_watch`: a comment after this long with nothing
 * written keeps the stream open. */
export const WATCH_PING_MS = 15_000;
/** The floor under FSEvents: a walk at least this often, the daemon's own poll
 *  (`daemon/workspace/routes_read.py` `WATCH_POLL_S = 0.5`). FSEvents can coalesce or drop events
 *  (Apple's File System Events guide: `kFSEventStreamEventFlagMustScanSubDirs`), so an event starts
 *  a walk at once and this timer catches what no event announced; the watch never sees less than
 *  the daemon's poll did. */
export const WATCH_FLOOR_MS = 500;
/** How long after the first event of a burst the walk starts, so a rename and the writes around it
 *  are one walk. The daemon's own poll was 500 ms (`WATCH_POLL_S`); a change is reported at most
 *  this long plus the walk after it lands. */
export const SETTLE_MS = 50;

/** What the host uses of a link's port: Electron's `MessagePortMain` has all of it. */
export interface LinkPort {
  on(event: "message", listener: (ev: { data: unknown }) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  postMessage(message: unknown): void;
  start(): void;
  close(): void;
}

/** What the host tells main to write: a trace tag of the watch, for the window whose subscriber it
 * was. */
export type TraceReport =
  | {
      window: number;
      name: Signal.FILES_WATCH_OPENED;
      payload: SignalPayloads[Signal.FILES_WATCH_OPENED];
    }
  | {
      window: number;
      name: Signal.FILES_WATCH_CLOSED;
      payload: SignalPayloads[Signal.FILES_WATCH_CLOSED];
    }
  | ({ window: number } & ReadReport);

/** The head of the answer a window host reconstructs: `daemon/exchange.py` `Exchange.begin_stream`
 * less `Connection`, which is the socket's. */
export const WATCH_HEAD: ReadonlyArray<readonly [string, string]> = [
  ["content-type", "text/event-stream"],
  ["cache-control", "no-cache"],
  ["x-accel-buffering", "no"],
];

// ── the walk
// ──────────────────────────────────────────────────────────────────────────────────────

/** Each file's path (relative, "/"-separated) with its modified nanoseconds and size, as
 * `_workspace_snapshot` keys them. */
export type Snapshot = Map<string, string>;

/** A directory's entries as `os.walk` splits them: the names it lists as files (every link, and
 *  every non-folder), and the folders it descends into (not a link, not `.git`). A link that is
 *  named `.git` and points at a folder is left out whole, as `os.walk` listed it among the folders
 *  and the daemon dropped it from there. */
async function sortEntries(
  dir: string,
  entries: fs.Dirent[],
): Promise<{ files: string[]; folders: string[] }> {
  const files: string[] = [];
  const folders: string[] = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      if (
        entry.name === ".git" &&
        (await stat(path.join(dir, entry.name)).then(
          (s) => s.isDirectory(),
          () => false,
        ))
      )
        continue;
      files.push(entry.name);
    } else if (entry.isDirectory()) {
      if (entry.name !== ".git") folders.push(entry.name);
    } else files.push(entry.name);
  }
  return { files: files.sort(byCodePoint), folders: folders.sort(byCodePoint) };
}

/** `_workspace_snapshot`: each file under `base` (a resolved folder) in the daemon's walk order,
 * and whether the walk stopped at `maxFiles`. */
export async function takeSnapshot(
  base: string,
  maxFiles: number = WATCH_MAX_FILES,
): Promise<{ files: Snapshot; truncated: boolean }> {
  const files: Snapshot = new Map();
  /** Walks one folder, files first, then its folders in order; true when the cap stopped the walk.
   */
  const visit = async (dir: string, rel: string): Promise<boolean> => {
    let entries: fs.Dirent[];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return false;
    } // `os.walk` skips a folder it cannot read
    const { files: names, folders } = await sortEntries(dir, entries);
    const kept = names.filter((name) => !name.startsWith(WRITE_TEMP_PREFIX));
    const stats = await Promise.all(
      kept.map((name) => lstat(path.join(dir, name), { bigint: true }).catch(() => null)),
    );
    for (const [index, name] of kept.entries()) {
      const st = stats[index];
      if (!st) continue;
      files.set(rel === "" ? name : `${rel}/${name}`, `${st.mtimeNs}:${st.size}`);
      if (files.size >= maxFiles) return true;
    }
    for (const folder of folders) {
      if (await visit(path.join(dir, folder), rel === "" ? folder : `${rel}/${folder}`))
        return true;
    }
    return false;
  };
  const truncated = await visit(base, "");
  return { files, truncated };
}

export interface Change {
  path: string;
  change: "created" | "modified" | "deleted";
}

/** `_workspace_changes`: created, modified (time or size) and deleted between two snapshots, sorted
 * by path, then change. */
export function snapshotChanges(before: Snapshot, after: Snapshot): Change[] {
  const out: Change[] = [];
  for (const [file, stamp] of after) {
    const was = before.get(file);
    if (was === undefined) out.push({ path: file, change: "created" });
    else if (was !== stamp) out.push({ path: file, change: "modified" });
  }
  for (const file of before.keys())
    if (!after.has(file)) out.push({ path: file, change: "deleted" });
  return out.sort((a, b) => byCodePoint(a.path, b.path) || byCodePoint(a.change, b.change));
}

// ── the stream's bytes
// ────────────────────────────────────────────────────────────────────────────

/** The ready event, as `msgspec.json.encode` writes `{"files": n, "truncated": b}` (no spaces). */
export const readyFrame = (files: number, truncated: boolean): string =>
  `event: ready\ndata: ${JSON.stringify({ files, truncated })}\n\n`;
/** A change event. */
export const changesFrame = (changes: Change[]): string =>
  `data: ${JSON.stringify({ changes })}\n\n`;
export const PING_FRAME = ": ping\n\n";

// ── the read group (sprint 713)
// ───────────────────────────────────────────────────────────────────

/** The routes of the read group: GET `/file`, `/lines` and `/bytes` under `/api/session/<id>/`
 *  (sprint 713), the listing group's `/files`, `/files/list` and `/files/find` (sprint 714;
 *  `listing.ts`), the diff group's `/diff` (sprint 715; `git.ts`) and the search group's `/search`
 *  and `/search/replace` (sprint 716; `search.ts`) and the write group's `PUT /file` (sprint 717;
 *  `write.ts`). */
export type ReadRoute =
  "file" | "lines" | "bytes" | "files" | "list" | "find" | "diff" | "search" | "replace" | "write";

/** `daemon/workspace/read.py` WORKSPACE_BYTES_MAX: at most this many bytes a request. */
export const BYTES_MAX = 256 * 1024;
/** `daemon/workspace/read.py` LINES_STEP, LINES_MAX, LINE_PIECE, `_LINE_BLOCK` and
 *  `_LINE_INDEX_KEEP`: an offset is kept for every 1,024th line, a request gives at most 2,000
 *  lines, a line is sent in pieces of 64 KiB, a file is scanned in 1 MiB blocks, and 8 line indexes
 *  are kept. */
export const LINES_STEP = 1024;
export const LINES_MAX = 2000;
export const LINE_PIECE = 64 * 1024;
const LINE_BLOCK = 1 << 20;
const LINE_INDEX_KEEP = 8;
/** How much of a file the host's reader takes at a time. */
const READ_CHUNK = 256 * 1024;
/** What a read that succeeded reports to the trace, as the daemon wrote it. */
export type ReadReport =
  | { name: Signal.FILE_READ; payload: SignalPayloads[Signal.FILE_READ] }
  | { name: Signal.FILE_LINES_READ; payload: SignalPayloads[Signal.FILE_LINES_READ] }
  | { name: Signal.FILE_BYTES_READ; payload: SignalPayloads[Signal.FILE_BYTES_READ] }
  | ListingReport
  | DiffReport
  | SearchReport
  | WriteReport;

/** A read that succeeded: the daemon's body, and the tag the daemon wrote with it. A write answers
 *  the daemon's own refusal of its ask for the record as it was given (`status` and `statusText`,
 *  no tag); an answer with no `status` is a 200. */
export interface ReadSuccess {
  body: string;
  report: ReadReport | null;
  status?: number;
  statusText?: string;
}

/** The first value of each name in a query string, a pair with no value dropped, as Python's
 * `parse_qs(urlparse(path).query)[name][0]` reads it. */
export function queryValues(search: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(search))
    if (value !== "" && !values.has(key)) values.set(key, value);
  return values;
}

/** `int(text)` for the plain integers a client sends (an optional sign, up to 15 digits); the
 *  default when there is no text. Anything else (a letter, a space, an underscore, a number past a
 *  safe integer) is Python's to read and the daemon's to answer: null. */
function wholeNumber(text: string | undefined, fallback: number): number | null {
  if (text === undefined) return fallback;
  return /^[+-]?[0-9]{1,15}$/.test(text) ? Number(text) : null;
}

/** A file of the workspace: its resolved path and its facts. */
interface Found {
  target: string;
  info: fs.BigIntStats;
}

/** The file `rel` names inside `base`, or null when it is not a file in the workspace (the
 *  daemon's 404) or the host cannot be sure of it: the resolved path must be the path `realpath`
 *  gives, so a name the filesystem reads differently (a case or a Unicode form) is the daemon's. */
async function fileIn(base: string, rel: string): Promise<Found | null> {
  const target = await resolveInside(base, rel);
  if (target === null) return null;
  const info = await stat(target, { bigint: true }).catch(() => null);
  if (info === null || !info.isFile()) return null;
  return (await realpath(target).catch(() => null)) === target ? { target, info } : null;
}

/** The file API's name for an encoding (`FILE_ENCODINGS`) and FILE_READ's name for it
 * (`FILE_READ_ENCODING`). */
interface Encoding {
  api: string;
  tag: FileReadEncoding;
}
const ENCODINGS: Record<"utf-8" | "utf-8-bom" | "utf-16" | "latin-1" | "binary", Encoding> = {
  "utf-8": { api: "utf-8", tag: FileReadEncoding.UTF8 },
  "utf-8-bom": { api: "utf-8-bom", tag: FileReadEncoding.UTF8_BOM },
  "utf-16": { api: "utf-16", tag: FileReadEncoding.UTF16 },
  "latin-1": { api: "latin-1", tag: FileReadEncoding.LATIN1 },
  binary: { api: "binary", tag: FileReadEncoding.BINARY },
};

function encodingOf(decoded: { name: DecodedName } | null, data: Buffer): Encoding {
  if (decoded === null) return ENCODINGS.binary;
  if (decoded.name === "UTF-16") return ENCODINGS["utf-16"];
  if (decoded.name === "Latin-1") return ENCODINGS["latin-1"];
  return hasUtf8Mark(data) ? ENCODINGS["utf-8-bom"] : ENCODINGS["utf-8"];
}

/** `line_endings`: `lf`, `crlf`, `mixed`, or null for a text with no line break. */
function lineEndings(text: string): string | null {
  const crlf = text.split("\r\n").length - 1;
  const lf = text.split("\n").length - 1 - crlf;
  if (crlf === 0 && lf === 0) return null;
  if (crlf > 0 && lf > 0) return "mixed";
  return crlf > 0 ? "crlf" : "lf";
}

/** `workspace_read`: a file's facts and its text at any size. */
export async function readWhole(
  base: string,
  rel: string,
  asLatin1: boolean,
  session: string,
): Promise<ReadSuccess | null> {
  const found = await fileIn(base, rel);
  if (found === null) return null;
  const data = await readFile(found.target).catch(() => null);
  if (data === null) return null;
  const decoded = decodeAny(data);
  const encoding = encodingOf(decoded, data);
  const binaryText = asLatin1 ? data.toString("latin1") : null;
  const text = decoded === null ? binaryText : decoded.text;
  const size = Number(found.info.size);
  const body = jsonText({
    path: found.target.slice(base === "/" ? 1 : base.length + 1),
    size,
    modified: new PyFloat(modifiedSeconds(found.info.mtimeNs)),
    sha256: createHash("sha256").update(data).digest("hex"),
    encoding: encoding.api,
    line_endings: decoded === null ? null : lineEndings(decoded.text),
    text,
    read_only: decoded === null && !asLatin1,
  });
  return {
    body,
    report: {
      name: Signal.FILE_READ,
      payload: { session_id: session, bytes: size, encoding: encoding.tag },
    },
  };
}

// ── bytes
// ─────────────────────────────────────────────────────────────────────────────────────────

/** Up to `size` bytes of the file from `position`, as many as the file has. */
async function readFull(handle: FileHandle, position: number, size: number): Promise<Buffer> {
  const buffer = Buffer.alloc(size);
  let have = 0;
  while (have < size) {
    const { bytesRead } = await handle.read(buffer, have, size - have, position + have);
    if (bytesRead === 0) break;
    have += bytesRead;
  }
  return buffer.subarray(0, have);
}

/** `workspace_bytes`: up to 256 KiB of a file from `offset`, with the file's size, as base64. */
export async function readBytes(
  base: string,
  rel: string,
  offset: number,
  length: number,
  session: string,
): Promise<ReadSuccess | null> {
  if (offset < 0 || length < 0) return null;
  const found = await fileIn(base, rel);
  if (found === null) return null;
  const size = Number(found.info.size);
  const handle = await openFile(found.target, "r").catch(() => null);
  if (handle === null) return null;
  try {
    const data = await readFull(handle, Math.min(offset, size), Math.min(length, BYTES_MAX));
    const body = jsonText({ size, offset, length: data.length, data: data.toString("base64") });
    return {
      body,
      report: {
        name: Signal.FILE_BYTES_READ,
        payload: { session_id: session, offset, length: data.length },
      },
    };
  } catch {
    return null;
  } finally {
    await handle.close();
  }
}

// ── lines
// ─────────────────────────────────────────────────────────────────────────────────────────

/** A file read as Python's buffered reader reads one: a position, `readline(limit)` and
 * `read(count)`. */
class Reader {
  private chunk: Buffer = Buffer.alloc(0);
  private chunkAt = 0;
  private used = 0;

  constructor(private readonly handle: FileHandle) {}

  tell(): number {
    return this.chunkAt + this.used;
  }

  seek(position: number): void {
    if (position >= this.chunkAt && position <= this.chunkAt + this.chunk.length) {
      this.used = position - this.chunkAt;
      return;
    }
    this.chunk = Buffer.alloc(0);
    this.chunkAt = position;
    this.used = 0;
  }

  /** The bytes of the current chunk not yet taken, reading the next chunk when it is used up; none
   * at the end of the file. */
  private async unread(): Promise<Buffer> {
    if (this.used >= this.chunk.length) {
      const next = this.chunkAt + this.chunk.length;
      this.chunk = await readFull(this.handle, next, READ_CHUNK);
      this.chunkAt = next;
      this.used = 0;
    }
    return this.chunk.subarray(this.used);
  }

  /** Up to `limit` bytes, through the first line feed. */
  async readline(limit: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    let have = 0;
    while (have < limit) {
      const room = (await this.unread()).subarray(0, limit - have);
      if (room.length === 0) break;
      const feed = room.indexOf(0x0a);
      const take = feed >= 0 ? feed + 1 : room.length;
      parts.push(room.subarray(0, take));
      this.used += take;
      have += take;
      if (feed >= 0) break;
    }
    return Buffer.concat(parts);
  }

  /** Up to `count` bytes. */
  async read(count: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    let have = 0;
    while (have < count) {
      const take = (await this.unread()).subarray(0, count - have);
      if (take.length === 0) break;
      parts.push(take);
      this.used += take.length;
      have += take.length;
    }
    return Buffer.concat(parts);
  }
}

type Codec = "utf-8" | "latin-1" | "utf-16-le" | "utf-16-be";

/** A text file's lines (`_LineIndex`): its encoding as the file API names it, the codec its lines
 *  decode with, the bytes before the first line (a byte-order mark), its line break in bytes, its
 *  line count (line breaks plus one), and the byte offset of every 1,024th line. */
interface LineIndex {
  encoding: string;
  codec: Codec;
  start: number;
  newline: Buffer;
  lines: number;
  marks: number[];
}

const LF = Buffer.from([0x0a]);

/** The first line feed in `data` from `from` that starts on a code unit (an even offset), or -1:
 * UTF-16's line break. */
function alignedFind(data: Buffer, newline: Buffer, from: number): number {
  let at = data.indexOf(newline, from);
  while (at >= 0 && at % 2 === 1) at = data.indexOf(newline, at + 1);
  return at;
}

/** What a file's first bytes say: where its lines start, its line break, its codec and the name the
 * file API gives it. */
function formOf(head: Buffer): { start: number; newline: Buffer; codec: Codec; name: string } {
  if (head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf)
    return { start: 3, newline: LF, codec: "utf-8", name: "utf-8-bom" };
  if (head[0] === 0xff && head[1] === 0xfe)
    return { start: 2, newline: Buffer.from([0x0a, 0x00]), codec: "utf-16-le", name: "utf-16" };
  if (head[0] === 0xfe && head[1] === 0xff)
    return { start: 2, newline: Buffer.from([0x00, 0x0a]), codec: "utf-16-be", name: "utf-16" };
  return { start: 0, newline: LF, codec: "utf-8", name: "utf-8" };
}

interface Scan {
  breaks: number;
  marks: number[];
}

/** Counts the line feeds of a block at `pos` in a one-byte-break file, keeping the offset after
 * every 1,024th. */
function scanNarrow(block: Buffer, pos: number, scan: Scan): void {
  for (let at = block.indexOf(0x0a); at >= 0; at = block.indexOf(0x0a, at + 1)) {
    scan.breaks += 1;
    if (scan.breaks % LINES_STEP === 0) scan.marks.push(pos + at + 1);
  }
}

/** The same for a UTF-16 file: a break is two bytes on a code unit; an odd byte left over waits for
 * the next block, which is returned. */
function scanWide(block: Buffer, carry: Buffer, pos: number, newline: Buffer, scan: Scan): Buffer {
  const data = Buffer.concat([carry, block]);
  const base = pos - carry.length;
  const even = data.length - (data.length % 2);
  const head = data.subarray(0, even);
  for (let at = alignedFind(head, newline, 0); at >= 0; at = alignedFind(head, newline, at + 2)) {
    scan.breaks += 1;
    if (scan.breaks % LINES_STEP === 0) scan.marks.push(base + at + 2);
  }
  return data.subarray(even);
}

/** True while the blocks read so far are UTF-8. */
function stillUtf8(check: TextDecoder, block: Buffer | null): boolean {
  try {
    check.decode(block ?? undefined, { stream: block !== null });
    return true;
  } catch {
    return false;
  }
}

/** `_scan_lines`: one pass over a text file, 1 MiB at a time. */
async function scanLines(target: string): Promise<LineIndex> {
  const handle = await openFile(target, "r");
  try {
    const form = formOf(await readFull(handle, 0, 3));
    const check =
      form.name === "utf-8" ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }) : null;
    let valid = true;
    const scan: Scan = { breaks: 0, marks: [form.start] };
    let pos = form.start;
    let carry: Buffer = Buffer.alloc(0);
    for (
      let block = await readFull(handle, pos, LINE_BLOCK);
      block.length > 0;
      block = await readFull(handle, pos, LINE_BLOCK)
    ) {
      if (check !== null && valid) valid = stillUtf8(check, block);
      if (form.newline.length === 1) scanNarrow(block, pos, scan);
      else carry = scanWide(block, carry, pos, form.newline, scan);
      pos += block.length;
    }
    if (check !== null && valid) valid = stillUtf8(check, null);
    return valid
      ? {
          encoding: form.name,
          codec: form.codec,
          start: form.start,
          newline: form.newline,
          lines: scan.breaks + 1,
          marks: scan.marks,
        }
      : {
          encoding: "latin-1",
          codec: "latin-1",
          start: form.start,
          newline: form.newline,
          lines: scan.breaks + 1,
          marks: scan.marks,
        };
  } finally {
    await handle.close();
  }
}

/** The line indexes the host keeps: one per version of a file (path, size, modified time), the last
 *  eight. A second read of a version scans nothing; two reads of one version at once share one
 *  scan. */
export class LineIndexes {
  /** Passes made over a file so far, for the tests. */
  scans = 0;
  private readonly kept = new Map<string, Promise<LineIndex>>();

  of(target: string, info: fs.BigIntStats): Promise<LineIndex> {
    const key = `${target}\0${info.size}\0${info.mtimeNs}`;
    const held = this.kept.get(key);
    if (held) return held;
    this.scans += 1;
    const made = scanLines(target);
    this.kept.set(key, made);
    void made.catch(() => {
      this.kept.delete(key);
    });
    for (const oldest of this.kept.keys()) {
      if (this.kept.size <= LINE_INDEX_KEEP) break;
      this.kept.delete(oldest);
    }
    return made;
  }
}

/** `_read_line` for a one-byte break: the line's first 64 KiB and the count of its bytes past them;
 * the file is left after the break. */
async function readNarrow(reader: Reader): Promise<{ piece: Buffer; more: number }> {
  const piece = await reader.readline(LINE_PIECE);
  if (piece.length > 0 && piece[piece.length - 1] === 0x0a)
    return { piece: piece.subarray(0, -1), more: 0 };
  if (piece.length < LINE_PIECE) return { piece, more: 0 };
  let more = 0;
  for (;;) {
    const chunk = await reader.readline(LINE_BLOCK);
    if (chunk.length === 0) return { piece, more };
    if (chunk[chunk.length - 1] === 0x0a) return { piece, more: more + chunk.length - 1 };
    more += chunk.length;
  }
}

/** `_read_line` for UTF-16's two-byte break. */
async function readWide(reader: Reader, newline: Buffer): Promise<{ piece: Buffer; more: number }> {
  const got: Buffer[] = [];
  let have = 0;
  let more = 0;
  for (;;) {
    const here = reader.tell();
    const chunk = await reader.read(LINE_PIECE);
    const at = alignedFind(chunk, newline, 0);
    const take = at < 0 ? chunk : chunk.subarray(0, at);
    const kept = take.subarray(0, LINE_PIECE - have);
    got.push(kept);
    have += kept.length;
    more += Math.max(0, take.length - kept.length);
    if (at >= 0) {
      reader.seek(here + at + newline.length);
      return { piece: Buffer.concat(got), more };
    }
    if (chunk.length < LINE_PIECE) return { piece: Buffer.concat(got), more };
  }
}

/** `_whole_characters` for UTF-8: without a trailing sequence cut short. */
function wholeUtf8(piece: Buffer): number {
  let at = piece.length - 1;
  while (at >= 0 && piece.length - at <= 4 && (piece[at] & 0xc0) === 0x80) at -= 1;
  if (at < 0) return piece.length;
  const lead = piece[at];
  const need = lead < 0x80 ? 1 : lead >= 0xc0 && lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
  return piece.length - at < need ? at : piece.length;
}

/** `_whole_characters` for UTF-16: without an odd byte or a lone leading surrogate. */
function wholeUtf16(piece: Buffer, bigEndian: boolean): number {
  const even = piece.length - (piece.length % 2);
  if (even < 2) return even;
  const high = bigEndian ? piece[even - 2] : piece[even - 1];
  return high >= 0xd8 && high <= 0xdb ? even - 2 : even;
}

/** `_whole_characters`: how many of `piece`'s bytes end on a whole character (Latin-1: all of
 * them). */
function wholeCharacters(piece: Buffer, codec: Codec): number {
  if (codec === "latin-1") return piece.length;
  return codec === "utf-8" ? wholeUtf8(piece) : wholeUtf16(piece, codec === "utf-16-be");
}

/** `piece.decode(codec, errors="replace")`. */
function decodeReplace(piece: Buffer, codec: Codec): string {
  if (codec === "latin-1") return piece.toString("latin1");
  if (codec === "utf-8") return piece.toString("utf8");
  return decodeWide(piece, codec === "utf-16-be").text;
}

interface LineOut {
  text: string;
  more: number;
  rest?: number;
}

/** One line as `workspace_lines` sends it: its text without its break or a `\r` before it; a line
 *  past 64 KiB in part, cut on a whole character, with the count of bytes past it and the byte its
 *  unsent part starts at. */
async function oneLine(reader: Reader, index: LineIndex): Promise<LineOut> {
  const at = reader.tell();
  const { piece, more } =
    index.newline.length === 1 ? await readNarrow(reader) : await readWide(reader, index.newline);
  if (more === 0) {
    const text = decodeReplace(piece, index.codec);
    return { text: text.endsWith("\r") ? text.slice(0, -1) : text, more: 0 };
  }
  const kept = wholeCharacters(piece, index.codec);
  return {
    text: decodeReplace(piece.subarray(0, kept), index.codec),
    more: more + piece.length - kept,
    rest: at + kept,
  };
}

/** Lines `first` to `end - 1`: seek to the nearest kept line, read on to `first`, then read the
 * lines. */
async function readRange(
  target: string,
  index: LineIndex,
  first: number,
  end: number,
): Promise<LineOut[]> {
  const handle = await openFile(target, "r");
  try {
    const reader = new Reader(handle);
    reader.seek(index.marks[Math.floor(first / LINES_STEP)]);
    for (let skip = first % LINES_STEP; skip > 0; skip -= 1) {
      if (index.newline.length === 1) await readNarrow(reader);
      else await readWide(reader, index.newline);
    }
    const lines: LineOut[] = [];
    for (let left = end - first; left > 0; left -= 1) lines.push(await oneLine(reader, index));
    return lines;
  } finally {
    await handle.close();
  }
}

/** `workspace_lines`: lines `first` to `first + count - 1` (at most 2,000) of a text file, at any
 * size. */
export async function readLines(
  indexes: LineIndexes,
  base: string,
  rel: string,
  first: number,
  count: number,
  session: string,
): Promise<ReadSuccess | null> {
  if (first < 0 || count < 0) return null;
  const found = await fileIn(base, rel);
  if (found === null) return null;
  const index = await indexes.of(found.target, found.info).catch(() => null);
  if (index === null) return null;
  const from = Math.min(first, index.lines);
  const end = Math.min(index.lines, from + Math.min(count, LINES_MAX));
  const lines = end > from ? await readRange(found.target, index, from, end).catch(() => null) : [];
  if (lines === null) return null;
  const body = jsonText({
    size: Number(found.info.size),
    encoding: index.encoding,
    codec: index.codec,
    total: index.lines,
    from,
    lines,
  });
  return {
    body,
    report: {
      name: Signal.FILE_LINES_READ,
      payload: { session_id: session, from, count: lines.length },
    },
  };
}

// ── the shared watch
// ──────────────────────────────────────────────────────────────────────────────

/** `fs.watch` as the service uses it. A test passes a counting one. */
export type WatchFn = (
  root: string,
  options: { recursive: true; persistent: false },
  listener: (event: string, name: string | null) => void,
) => fs.FSWatcher;

/** An event under `.git`, or one that names a `.substrate-write-*` entry, is one the walk leaves
 *  out. A last component named `.git` is a file or folder the walk decides about (a `.git` file is
 *  listed; a `.git` folder is not), so it is not filtered here. */
export function ignoredEvent(name: string | null): boolean {
  if (name === null) return false;
  const parts = name.split(path.sep).filter((part) => part !== "");
  if (parts.slice(0, -1).includes(".git")) return true;
  const last = parts[parts.length - 1] ?? "";
  return last.startsWith(WRITE_TEMP_PREFIX);
}

interface Subscriber {
  readonly watcher: Watcher;
  /** The session it watches and the window whose link it came on: its tags carry them. */
  readonly session: string;
  readonly window: number;
  /** Tells the window host the stream ended because the host's watch did. */
  end(why: string): void;
  /** What this subscriber has been told of the workspace: the next change event is the difference
   * from it. */
  before: Snapshot;
  /** Change events sent: FILES_WATCH_CLOSED's `change_events`. */
  sent: number;
  send(text: string): void;
  lastWrite: number;
  ping: NodeJS.Timeout | null;
  closed: boolean;
}

class Watcher {
  readonly subscribers = new Set<Subscriber>();
  snapshot: Snapshot = new Map();
  truncated = false;
  private fsw: fs.FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;
  private floor: NodeJS.Timeout | null = null;
  private walking = false;
  private dirty = false;
  private dead = false;

  constructor(
    readonly root: string,
    private readonly service: FileService,
  ) {}

  /** Starts the `fs.watch`, then walks once: an event during the first walk marks it dirty and a
   * second walk follows. */
  async open(): Promise<void> {
    this.fsw = this.service.watchFn(
      this.root,
      { recursive: true, persistent: false },
      (_event, name) => {
        if (ignoredEvent(name)) return;
        this.dirty = true;
        this.schedule();
      },
    );
    this.service.fsWatchOpened += 1;
    this.fsw.on("error", () => this.die("the watch failed"));
    this.walking = true;
    this.dirty = false;
    const first = await takeSnapshot(this.root, this.service.maxFiles);
    this.service.walks += 1;
    this.snapshot = first.files;
    this.truncated = first.truncated;
    this.walking = false;
    if (this.dirty) this.schedule();
    if (!this.dead)
      this.floor = setInterval(() => {
        this.dirty = true;
        this.schedule();
      }, this.service.floorMs);
  }

  private schedule(): void {
    if (this.timer || this.walking || this.dead) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.walk();
    }, this.service.settleMs);
  }

  /** One walk: every subscriber is told what changed since it last was. */
  private async walk(): Promise<void> {
    if (this.dead || this.walking) return;
    this.walking = true;
    this.dirty = false;
    let next: { files: Snapshot; truncated: boolean };
    try {
      next = await takeSnapshot(this.root, this.service.maxFiles);
    } catch {
      this.walking = false;
      this.die("the walk failed");
      return;
    }
    this.service.walks += 1;
    this.walking = false;
    if (this.dead) return;
    this.snapshot = next.files;
    this.truncated = next.truncated;
    for (const sub of [...this.subscribers]) {
      const changes = snapshotChanges(sub.before, next.files);
      sub.before = next.files;
      if (changes.length === 0) continue;
      sub.sent += 1;
      sub.send(changesFrame(changes));
    }
    if (this.dirty) this.schedule();
  }

  /** The watch cannot go on: every subscriber's stream ends, and the page's `EventSource`
   * reconnects. */
  die(why: string): void {
    if (this.dead) return;
    for (const sub of [...this.subscribers]) this.service.endSubscriber(sub, why);
    this.release();
  }

  /** Drops the `fs.watch` and the table entry. */
  release(): void {
    this.dead = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.floor) clearInterval(this.floor);
    this.floor = null;
    if (this.fsw) {
      this.fsw.close();
      this.service.fsWatchClosed += 1;
    }
    this.fsw = null;
    if (this.service.watchers.get(this.root) === this) this.service.watchers.delete(this.root);
  }
}

export interface FileServiceOptions {
  watch?: WatchFn;
  report?: (message: TraceReport) => void;
  pingMs?: number;
  settleMs?: number;
  floorMs?: number;
  maxFiles?: number;
  /** What runs a search or a replace (sprint 718); the default is the pool of Worker threads. */
  searchRunner?: SearchRunner;
  /** What puts a save's edit on the record (sprint 717); the default asks the daemon over its
   * socket. */
  appender?: RecordAppender;
}

/** What the service has done: watches held now, `fs.watch` calls opened and closed, subscribers,
 * walks. */
export interface FileServiceStats {
  watchers: number;
  subscribers: number;
  fsWatchOpened: number;
  fsWatchClosed: number;
  walks: number;
}

/** The messages a window host sends over its link. */
interface WatchMessage {
  op: "watch";
  id: string;
  session: string;
  root: string;
}
/** A read (sprint 713): the route, the session and its workspace folder (from the daemon's
 * manifest), and the request's query string. */
export interface ReadMessage {
  op: "read";
  id: string;
  route: ReadRoute;
  session: string;
  root: string;
  query: string;
  body?: string;
}

const READ_ROUTES: ReadonlySet<unknown> = new Set<ReadRoute>([
  "file",
  "lines",
  "bytes",
  "files",
  "list",
  "find",
  "diff",
  "search",
  "replace",
  "write",
]);

/** A well-formed `read` message, or null: the window host is this link's only peer, and each field
 * is still checked. */
function readMessage(m: Record<string, unknown>): ReadMessage | null {
  const { op, id, route, session, root, query, body } = m;
  if (
    op !== "read" ||
    typeof id !== "string" ||
    typeof session !== "string" ||
    typeof root !== "string" ||
    typeof query !== "string"
  )
    return null;
  if (body !== undefined && typeof body !== "string") return null;
  return READ_ROUTES.has(route)
    ? {
        op,
        id,
        route: route as ReadRoute,
        session,
        root,
        query,
        ...(body === undefined ? {} : { body }),
      }
    : null;
}

/** The head of a read's answer: what `daemon/exchange.py` `Exchange.send` writes for a JSON body,
 * less `Server` and `Date`. */
export const readHead = (bodyBytes: number): Array<[string, string]> => [
  ["content-type", "application/json"],
  ["content-length", String(bodyBytes)],
  ["cache-control", "no-store, no-cache, must-revalidate, max-age=0"],
];

export class FileService {
  readonly watchFn: WatchFn;
  readonly settleMs: number;
  readonly floorMs: number;
  readonly maxFiles: number;
  /** One watcher per resolved workspace folder, shared by every subscriber to it. */
  readonly watchers = new Map<string, Watcher>();
  fsWatchOpened = 0;
  fsWatchClosed = 0;
  walks = 0;
  /** The line indexes of the files `/lines` reads (sprint 713). */
  readonly lineIndexes = new LineIndexes();
  private readonly report: (message: TraceReport) => void;
  private readonly pingMs: number;
  private readonly searchRunner: SearchRunner;
  private readonly appender: RecordAppender;
  /** The workspaces being opened, so two requests for one folder at once share one watcher. */
  private readonly opening = new Map<string, Promise<Watcher>>();

  constructor(options: FileServiceOptions = {}) {
    this.watchFn = options.watch ?? ((root, opts, listener) => fs.watch(root, opts, listener));
    this.report = options.report ?? (() => undefined);
    this.pingMs = options.pingMs ?? WATCH_PING_MS;
    this.floorMs = options.floorMs ?? WATCH_FLOOR_MS;
    this.settleMs = options.settleMs ?? SETTLE_MS;
    this.maxFiles = options.maxFiles ?? WATCH_MAX_FILES;
    this.searchRunner = options.searchRunner ?? searchWorkers.run;
    this.appender = options.appender ?? daemonAppender();
  }

  stats(): FileServiceStats {
    let subscribers = 0;
    for (const watcher of this.watchers.values()) subscribers += watcher.subscribers.size;
    return {
      watchers: this.watchers.size,
      subscribers,
      fsWatchOpened: this.fsWatchOpened,
      fsWatchClosed: this.fsWatchClosed,
      walks: this.walks,
    };
  }

  /** The folder `root` names, resolved, or null when it is not an absolute path to a folder. */
  private async folder(root: string): Promise<string | null> {
    if (!path.isAbsolute(root)) return null;
    try {
      const real = await realpath(root);
      return (await stat(real)).isDirectory() ? real : null;
    } catch {
      return null;
    }
  }

  private async watcherFor(real: string): Promise<Watcher> {
    const held = this.watchers.get(real);
    if (held) return held;
    const pending = this.opening.get(real);
    if (pending) return pending;
    const made = (async () => {
      const watcher = new Watcher(real, this);
      await watcher.open();
      this.watchers.set(real, watcher);
      return watcher;
    })();
    this.opening.set(real, made);
    try {
      return await made;
    } finally {
      this.opening.delete(real);
    }
  }

  /** One read of the groups: the daemon's body, or null for whatever the daemon is to answer (a
   *  refusal, a fault, a number or a name the host does not read as Python does). */
  async read(
    m: ReadMessage,
    signal: AbortSignal = new AbortController().signal,
  ): Promise<ReadSuccess | null> {
    const base = await this.folder(m.root);
    if (base === null) return null;
    try {
      return await this.readers[m.route](base, queryValues(m.query), m.session, signal, m.body);
    } catch {
      return null;
    }
  }

  /** Each route's read, by name: the read group here, the listing group in `listing.ts`, the diff
   * group in `git.ts`, the search group in `search.ts`. */
  private readonly readers: Record<
    ReadRoute,
    (
      base: string,
      query: Map<string, string>,
      session: string,
      signal: AbortSignal,
      body: string | undefined,
    ) => Promise<ReadSuccess | null>
  > = {
    file: (base, query, session) =>
      readWhole(base, query.get("path") ?? "", query.get("as") === "latin-1", session),
    lines: (base, query, session) => this.readLinesOf(base, query, session),
    bytes: (base, query, session) => this.readBytesOf(base, query, session),
    files: (base, query, session) => listFolder(base, query.get("dir") ?? "", session),
    list: (base, _query, session) => listAll(base, session),
    find: (base, query, session) =>
      findNames(base, query.get("q") ?? "", query.get("fuzzy") === "1", session),
    diff: (base, query, session, signal) =>
      readDiff(base, query.get("path") ?? "", session, signal),
    search: (base, query, session, signal, body) =>
      this.searchRunner({ kind: "search", base, query, body, session }, signal),
    replace: (base, query, session, signal, body) =>
      body === undefined
        ? Promise.resolve(null)
        : this.searchRunner({ kind: "replace", base, query, body, session }, signal),
    write: (base, query, session, signal, body) =>
      body === undefined
        ? Promise.resolve(null)
        : writeInWorkspace(base, query.get("path") ?? "", body, session, this.appender, signal),
  };

  private async readLinesOf(
    base: string,
    query: Map<string, string>,
    session: string,
  ): Promise<ReadSuccess | null> {
    const first = wholeNumber(query.get("from"), 0);
    const count = wholeNumber(query.get("count"), LINES_MAX);
    return first === null || count === null
      ? null
      : readLines(this.lineIndexes, base, query.get("path") ?? "", first, count, session);
  }

  private readBytesOf(
    base: string,
    query: Map<string, string>,
    session: string,
  ): Promise<ReadSuccess | null> {
    const offset = wholeNumber(query.get("offset"), 0);
    const length = wholeNumber(query.get("length"), BYTES_MAX);
    return Promise.resolve(
      offset === null || length === null
        ? null
        : readBytes(base, query.get("path") ?? "", offset, length, session),
    );
  }

  /** One window's link: answers `ping` and serves `watch`, `read` and `cancel`. A link that closes
   * ends every watch its window holds. */
  attachHostLink(window: number, port: LinkPort): void {
    const streams = new Map<string, Subscriber | "opening">();
    /** The reads asked and not yet answered, so a cancel (or a closed link) drops an answer nobody
     * waits for and stops the work a diff has started. */
    const reads = new Map<string, AbortController>();
    const post = (message: unknown): void => {
      try {
        port.postMessage(message);
      } catch {
        /* the port closed */
      }
    };
    const bytes = (text: string): ArrayBuffer => {
      const buf = Buffer.from(text);
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    };
    const cancel = (id: string): void => {
      reads.get(id)?.abort();
      reads.delete(id);
      const held = streams.get(id);
      streams.delete(id);
      if (held && held !== "opening") this.closeSubscriber(held);
    };
    const answerRead = async (m: ReadMessage): Promise<void> => {
      const abort = new AbortController();
      reads.set(m.id, abort);
      const done = await this.read(m, abort.signal);
      if (done?.report) this.report({ window, ...done.report });
      if (!reads.delete(m.id)) return; // cancelled while it read
      if (done === null) {
        post({ id: m.id, ev: "refused", reason: "the daemon answers this read" });
        return;
      }
      post({
        id: m.id,
        ev: "answer",
        status: done.status ?? 200,
        statusText: done.statusText ?? "OK",
        headers: readHead(Buffer.byteLength(done.body)),
        bytes: bytes(done.body),
      });
    };
    const watch = async (m: WatchMessage): Promise<void> => {
      streams.set(m.id, "opening");
      const real = await this.folder(m.root);
      if (real === null) {
        if (streams.delete(m.id)) post({ id: m.id, ev: "refused", reason: "not a folder" });
        return;
      }
      let watcher: Watcher;
      try {
        watcher = await this.watcherFor(real);
      } catch (err) {
        if (streams.delete(m.id))
          post({
            id: m.id,
            ev: "refused",
            reason: err instanceof Error ? err.message : "the watch did not start",
          });
        return;
      }
      if (streams.get(m.id) !== "opening") return; // cancelled while it opened
      const sub: Subscriber = {
        watcher,
        session: m.session,
        window,
        before: watcher.snapshot,
        sent: 0,
        lastWrite: Date.now(),
        ping: null,
        closed: false,
        send: (text) => {
          sub.lastWrite = Date.now();
          this.arm(sub);
          post({ id: m.id, ev: "bytes", bytes: bytes(text) });
        },
        end: (why) => {
          streams.delete(m.id);
          post({ id: m.id, ev: "end", reason: why });
        },
      };
      streams.set(m.id, sub);
      watcher.subscribers.add(sub);
      post({ id: m.id, ev: "open", head: { status: 200, headers: WATCH_HEAD } });
      this.report({
        window,
        name: Signal.FILES_WATCH_OPENED,
        payload: {
          session_id: m.session,
          files: watcher.snapshot.size,
          truncated: watcher.truncated,
        },
      });
      sub.send(readyFrame(watcher.snapshot.size, watcher.truncated));
    };
    const ops = new Map<string, (m: Record<string, unknown>, id: string) => void>([
      ["ping", (m, id) => post({ id, ev: "pong", t: m.t, pid: process.pid })],
      [
        "watch",
        (m, id) => {
          if (typeof m.session === "string" && typeof m.root === "string" && !streams.has(id))
            void watch({ op: "watch", id, session: m.session, root: m.root });
        },
      ],
      [
        "read",
        (m, id) => {
          const read = readMessage(m);
          if (read && !reads.has(id)) void answerRead(read);
        },
      ],
      ["cancel", (_m, id) => cancel(id)],
    ]);
    port.on("message", (ev) => {
      const m = ev.data as Record<string, unknown> | null;
      if (m && typeof m.id === "string" && typeof m.op === "string") ops.get(m.op)?.(m, m.id);
    });
    port.on("close", () => {
      for (const id of [...reads.keys()]) cancel(id);
      for (const id of [...streams.keys()]) cancel(id);
    });
    port.start();
  }

  /** (Re)starts the subscriber's ping timer: `pingMs` after its last write. */
  private arm(sub: Subscriber): void {
    if (sub.ping) clearTimeout(sub.ping);
    if (sub.closed) return;
    sub.ping = setTimeout(() => {
      sub.ping = null;
      if (sub.closed) return;
      sub.send(PING_FRAME);
    }, this.pingMs);
  }

  /** The subscriber's stream ends because the host's watch did: the window host is told, then the
   * subscriber closes. */
  endSubscriber(sub: Subscriber, why: string): void {
    sub.end(why);
    this.closeSubscriber(sub);
  }

  /** A subscriber is done: its closing tag is reported, and the last one out closes the `fs.watch`.
   */
  private closeSubscriber(sub: Subscriber): void {
    if (sub.closed) return;
    sub.closed = true;
    if (sub.ping) clearTimeout(sub.ping);
    sub.ping = null;
    const watcher = sub.watcher;
    watcher.subscribers.delete(sub);
    this.report({
      window: sub.window,
      name: Signal.FILES_WATCH_CLOSED,
      payload: { session_id: sub.session, change_events: sub.sent },
    });
    if (watcher.subscribers.size === 0) watcher.release();
  }
}
