// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/file_service_parity.ts — the file service in the service host answers what the daemon
// answers (sprint 712, connection refactor stage 5). Every later stage-5 card adds its routes here.
//
// A Node script, no Electron. It starts the daemon from server.py on a fresh state root and runs
// the cases of card 652's characterization (tests/test_file_routes_*.py) for each moved route
// against two answerers and compares them:
//   - the daemon, over HTTP (`GET /api/session/<id>/files/watch`);
//   - the service host's file service (electron/service_host/files.ts), over a port as the window
//     host speaks to it, and the window host's own routing of the page's `EventSource`
//     (electron/window_host/main.ts `routedDaemon`), over the same service.
// Each answerer has a workspace of its own, built the same way, so the cases that change files
// change each side's copy alike.
//
// The routes so far, from 652's watch cases:
//   - watch: the ready event, the change events found after a burst of writes (what the walk leaves
//     out, what it reports), and the head; compared as bytes: the ready frame whole, each change
//     frame re-encoded from its own JSON to the same bytes, the sorted union of the changes. The
//     daemon found changes by polling every 0.5 s and the service host finds them after an event,
//     so the events a run splits the changes into differ with timing on either side (as they do
//     between two runs of the daemon); the union is what the page draws from, and each event's own
//     order (by path) is checked on its own.
//   - watch, a quiet stream: after 15 s the ping comment, byte for byte (the daemon's constant
//     WATCH_PING).
//   - watch, a tree past 20,000 files: the ready event says 20,000 and truncated, and a change to
//     the first file the walk drops reports nothing on either side while one to the last it keeps
//     does (the walk order is the daemon's, `os.walk` with sorted names).
//   - watch, the daemon's own refusals (a session it does not know, a workspace that is gone): the
//     window host's routing asks the daemon, which answers them with its own text and trace; the
//     status and body equal a direct request's.
//   - watch, a walk's rules on an odd tree (a link to a folder, a link named `.git` to a folder, a
//     file named `.git`, a folder named for the server's temporary files, a broken link, non-ASCII
//     names): the same ready event on both sides.
// The read group (sprint 713), from 652's /file, /lines and /bytes cases and the shapes the port
// itself must read as Python does: every file is read three ways and the answers compared as bytes
// (status, reason phrase, content type, cache control, length, body): the daemon over HTTP, the
// service host over a raw link, and the window host's routing of the page's request
// (`routedDaemon.request`) with a request spy on its daemon connection. A request the daemon
// refuses (400 or 404) or reads in a way the host does not (a number Python reads and the host does
// not) is not answered by the service host: the window host's answer is the daemon's, the daemon
// was asked once for the read, and no tag was reported. A request the host answers is one the
// daemon was asked nothing for but the session's manifest, and the tag it reports (FILE_READ,
// FILE_LINES_READ, FILE_BYTES_READ) equals the payload the daemon's own answer implies. Also: the
// line indexes (one scan a version, shared by reads at once, eight kept, a changed file scanned
// again) and the window host with no link, a cancelled read and a link that closes under a read.
// The listing group (sprint 714), from 652's /files, /files/list and /files/find cases and the
// shapes the port itself must read as Python does: the same three answerers and the same checks as
// the read group. A folder listing (kinds, the sort without case, links, modified times, the
// folders and links the walk skips), the search's walk under every ignore form the daemon reads
// (nested files, negation, anchors, `**`, classes, escapes, comments, trailing blanks, CRLF,
// Python's line breaks and blanks, a byte-order mark, an ignore file that is a folder), the
// 50,000-file cut, an unreadable folder, the find by name (case, fuzzy, regular-expression
// characters, the 512-file cut, a query's length in code points) and the tags each reports
// (FILES_LISTED, FILES_LISTED_ALL, FILES_FOUND). What the host does not read as Python does (an
// ignore class outside its subset, an ignore file that is not UTF-8, a name holding U+FFFD or one
// of the 28 code points `str.lower` and `toLowerCase` map differently, a modified time next to the
// epoch) is the daemon's: the window host's answer is the daemon's and no tag is reported.
// FILE_PARITY_ONLY=listing runs this group alone. The diff group (sprint 715), from 652's /diff
// cases and the shapes the port itself must read as Python and git do: the same three answerers and
// the same checks as the read group, against real repositories the harness builds with git. The
// whole-workspace diff and one file's hunks over every kind of change (a modified, an added, a
// deleted, a renamed (on disk and staged), an untracked, a binary and an executable-bit file, files
// in Latin-1, UTF-16, with a byte-order mark and with CRLF, an ignored file, a file staged and then
// edited, a link, a file with no final newline, an empty one, text that Python splits and git does
// not (U+2028, U+0085, U+001C to U+001E, a lone carriage return, `\v`, `\f`), lines that read as
// the diff's own file headers, a non-ASCII name, a name with a space, a quote and a tab), the path
// forms (a folder, `.`, `..`, an absolute path, a NUL, a path through a link, a path that does not
// exist, the first of two `path` values, a blank one), and each shape of workspace (a repository, a
// repository with no commit, a folder outside every repository, a folder holding repositories at
// each depth the scan reaches and not past it, a repository inside a repository, a workspace inside
// a repository, one reached through a link, a `.git` that is not a repository, a repository whose
// paths git does not quote, a file rewritten in the second its index was written, and a repository
// of 2,000 files). A path the daemon refuses (400) or faults on (500: a deleted file whose base is
// not UTF-8) is the daemon's: the service host does not answer it. Also: git missing, a git that
// outlasts its deadline (both against the daemon's own `workspace_diff` run in Python with the same
// PATH or a shortened timeout), and a cancelled read, which kills the git it started.
// FILE_PARITY_ONLY=diff runs this group alone. The search group (sprint 716), from 652's /search
// and /search/replace cases and the shapes the port itself must read as Python does: the same three
// answerers and the same checks, with the POST bodies the page sends (the editor's unsaved buffers
// among them). GET and POST /search and POST /search/replace over: case, whole word and
// regular-expression flags; include and exclude globs; names and text matched; the 2,000-line and
// 500-name cuts; a line cut at 1,000 code points beside an astral character; CRLF, a lone carriage
// return, a byte-order mark, a file that is not UTF-8 or holds a NUL byte; an unreadable folder;
// each replace scope (all, a file, one match) with `$1`, `$&`, `$$` and `\\n`; and every form of
// body the daemon reads (an empty body, `null`, an array, a boolean flag, a string flag). What the
// host does not read as Python does (a pattern outside the forms of `py_regex.ts`, a text holding
// U+0130, U+0131 or a code point on which Unicode 16 and 17 differ, a number or a type the daemon
// reads and the host does not) is the daemon's. Also: a search with a 7 MB unsaved buffer, which
// the daemon refuses with a 413 and the host answers (checked against the daemon's own
// `workspace_search` and `workspace_replace` run in Python), a body just under the daemon's cap, a
// cancelled search, and `caseSearchPatterns`, which runs the daemon's own `search_regex` and the
// host's pattern over a generated set of patterns and lines and compares every match.
// FILE_PARITY_ONLY=search runs this group alone. The write group (sprint 717), from 652's PUT /file
// cases and the shapes the port itself must read as Python does: three worlds, each a copy of one
// workspace with a session of its own that has had a turn (so its record is at rest): the daemon
// over HTTP, the service host over a raw link, and the window host's routing of the page's PUT
// (`routedDaemon.request`). The service host writes the file and asks the daemon, over its socket,
// to put the edit on that world's record. Every case is sent to the three and compared: the answer
// (status, reason phrase, headers, every byte, the `seq` among them), the files each world holds
// afterwards (bytes and mode, the temporary file gone), the edit the service host put on the record
// (the path, the old and the new text, the view), and, at the end, the FileWritten entries each
// record holds (seq and payload). A save the daemon refuses (a stale hash, a file that is not in
// the encoding named, a path outside the workspace, a body that is not a save) or reads in a way
// the host does not (a `\ud800` escape, a `view` that is not text) is not answered by the service
// host: it changes no file and asks nothing of the record, and the window host's answer is the
// daemon's. Also: a session with no record (written off the record), a text of 7 MB (the daemon
// reads a PUT body of any size), the window host's routing table for PUT, and a save the host
// cannot finish: the record's own refusal (a busy record is its 503, answered as given, the file
// untouched), a record that does not answer, a cancel before the record is asked (the temporary
// file removed) and one after it (the write completes, is reported and is not answered), and a
// rename that fails after the edit is on the record (a 500, the temporary file gone).
// FILE_PARITY_ONLY=write runs this group alone. What only the service host does, counted: two
// windows watching one workspace share one `fs.watch`; the last to leave closes it; a link that
// closes ends its watches and reports the closing tag; the tags it reports (FILES_WATCH_OPENED,
// FILES_WATCH_CLOSED).
//
// The parity table at the end prints, for each route and case, the hash of the daemon's answer and
// of the service host's. Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself
// failed.

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { mkdirSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { setTimeout as sleep } from "node:timers/promises";
import * as net from "node:net";
import {
  FileService,
  PING_FRAME,
  type TraceReport,
  type WatchFn,
} from "../electron/service_host/files";
import { Unsupported } from "../electron/service_host/daemon_forms";
import { compileQuery, spansOf } from "../electron/service_host/search";
import {
  daemonAppender,
  writeInWorkspace,
  type RecordAppend,
  type RecordAppender,
  type RecordEdit,
} from "../electron/service_host/write";
import { readDiff } from "../electron/service_host/git";
import {
  ServiceLink,
  movedRequest,
  routedDaemon,
  type HostPort,
} from "../electron/window_host/main";
import {
  Cancelled,
  DaemonRequests,
  SseParser,
  daemonSocketPath,
  type SseEvent,
  type StreamEnd,
} from "../electron/window_host/requests";
import { DiffReadBase, FileWrittenWritten, Signal } from "../electron/signals.gen";
import { daemonAt } from "./library/daemon_client";
import { scratchDir } from "./library/scratch_folders";
import { ServerHandle } from "./flows/test_server";

/** A Unix socket path is limited to sizeof(sun_path): 104 bytes on macOS (unix(4)). */
const SOCKET_PATH_LIMIT = 104;
const BOUND = 20_000;
const local = new ServerHandle();

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}
const hash = (text: string | Buffer): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 12);
const table: Array<{ route: string; case: string; daemon: string; service: string }> = [];
function row(route: string, name: string, daemon: string, service: string): void {
  table.push({ route, case: name, daemon, service });
}

// ── timing (sprint 719): a line per case and per group, and a table at the end
// ───────────────────── Each line is written as the case ends, so a hung run shows where it
// stopped. A write to a pipe is asynchronous in Node, and `process.exit` drops what the pipe has
// not taken: measured here, a script that logged 400,000 lines and called `process.exit` into `|
// tail -n 1` lost its last line. The run therefore exits through `exitAfterFlush`, which waits for
// stdout to drain.

/** Exits with `code` once everything written to stdout and stderr has reached the pipe or file. */
function exitAfterFlush(code: number): void {
  process.stderr.write("", () => process.stdout.write("", () => process.exit(code)));
}

interface Timing {
  group: string;
  name: string;
  ms: number;
}
const timings: Timing[] = [];
let currentGroup = "setup";

function noteTime(group: string, name: string, began: number): void {
  const ms = performance.now() - began;
  timings.push({ group, name, ms });
  console.log(`TIME  ${group} | ${name} | ${ms.toFixed(0)} ms`);
}

/** Runs `fn` and writes its elapsed time as a TIME line under the current group. */
async function timed<T>(name: string, fn: () => Promise<T> | T): Promise<T> {
  const began = performance.now();
  try {
    return await fn();
  } finally {
    noteTime(currentGroup, name, began);
  }
}

/** The per-group table, with the slowest cases of each group. */
function printTimings(): void {
  const groups = [...new Set(timings.map((t) => t.group))];
  console.log("\ntiming table: group | cases timed | total (s)");
  for (const group of groups) {
    const own = timings.filter((t) => t.group === group && t.name !== "(group)");
    const whole = timings.find((t) => t.group === group && t.name === "(group)");
    console.log(
      `  ${group} | ${own.length} | ${((whole?.ms ?? own.reduce((a, t) => a + t.ms, 0)) / 1000).toFixed(1)}`,
    );
  }
  console.log("slowest 25 cases: group | case | ms");
  for (const t of timings
    .filter((x) => x.name !== "(group)")
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 25))
    console.log(`  ${t.group} | ${t.name} | ${t.ms.toFixed(0)}`);
}

// ── the fixture workspaces (tests/fixtures/workspace_builder.py's repository workspace, written
// here) ──────────────────

const COMMITTED: Record<string, string | Buffer> = {
  ".gitignore": "*.log\nbuild/\nnode_modules/\n/link_out\n",
  "README.md": "# Fixture\nfind the needle here\n",
  "latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]),
  "utf16.txt": Buffer.from("﻿hi\n", "utf16le"),
  "data/pic.bin": Buffer.concat([
    Buffer.from([0, 1, 2, 255]),
    Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
  ]),
  "src/deep/nested/util.py": "NEEDLE = 1\nneedles = 2\nOTHER = 3\n",
  "big_lines.txt": Array.from({ length: 2500 }, (_, i) => `line ${i + 1}\n`).join(""),
  "src/app.py": "def main():\n    return 2\n",
};
const IGNORED: Record<string, string> = {
  "debug.log": "needle in an ignored log\n",
  "build/out.js": "needle in an ignored folder\n",
  "node_modules/pkg/index.js": "needle in a skipped folder\n",
};
const CHANGED_FILE = "src/app.py";

function put(root: string, files: Record<string, string | Buffer>): void {
  for (const [rel, data] of Object.entries(files)) {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), data);
  }
}

interface Fixture {
  ws: string;
  outside: string;
}
/** A git repository holding the shapes of 652's fixture: the committed files, the changed one, the
 *  ignored ones, a link out of the workspace. It is a real repository (`git init`); the watch reads
 *  no history. */
function repoWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const outside = join(base, "outside");
  mkdirSync(ws, { recursive: true });
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, "secret.txt"), "outside the workspace\n");
  spawnSync("git", ["-C", ws, "init", "-q", "-b", "main"], { stdio: "ignore" });
  put(ws, { ...COMMITTED, ...IGNORED });
  symlinkSync(outside, join(ws, "link_out"));
  return { ws, outside };
}

// ── the daemon
// ────────────────────────────────────────────────────────────────────────────────────

/** What one answerer gave: the head, and every byte of the body read until `stop` held. */
interface Answer {
  status: number;
  headers: Record<string, string>;
  raw: string;
}

/** Opens the daemon's watch, runs `act` once the ready event is in, and reads until `stop` holds of
 * the body. */
async function daemonWatch(
  session: string,
  act: () => Promise<void> | void,
  stop: (raw: string) => boolean,
  bound = BOUND,
): Promise<Answer> {
  return new Promise<Answer>((resolve, reject) => {
    const req = http.get(`${local.baseUrl}/api/session/${session}/files/watch`, (res) => {
      let raw = "";
      let acted = false;
      const headers: Record<string, string> = {};
      for (const key of ["content-type", "cache-control", "x-accel-buffering"])
        headers[key] = String(res.headers[key] ?? "");
      const done = (): void => {
        clearTimeout(timer);
        resolve({ status: res.statusCode ?? 0, headers, raw });
        res.destroy();
        req.destroy();
      };
      const timer = setTimeout(() => {
        reject(
          new Error(
            `the daemon's watch: nothing to stop on in ${bound} ms; read ${JSON.stringify(raw.slice(0, 300))}`,
          ),
        );
        res.destroy();
        req.destroy();
      }, bound);
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        raw += chunk;
        if (!acted && raw.includes("\n\n")) {
          acted = true;
          void Promise.resolve(act()).catch(reject);
        }
        if (stop(raw)) done();
      });
      res.on("error", () => undefined);
    });
    req.on("error", (err) => {
      if (!(err as NodeJS.ErrnoException).code?.startsWith("ECONNRESET")) reject(err);
    });
  });
}

// ── the service host, as a window host speaks to it
// ───────────────────────────────────────────────

/** A Node `MessagePort` end as the structural port the host code uses. */
function hostEnd(port: NodePort): HostPort {
  const end: HostPort = {
    on(event: "message" | "close", listener: ((ev: { data: unknown }) => void) & (() => void)) {
      if (event === "message") port.on("message", (data: unknown) => listener({ data }));
      else port.on("close", () => listener());
      return end;
    },
    postMessage: (message: unknown) => port.postMessage(message),
    start: () => port.start(),
    close: () => port.close(),
  };
  return end;
}

/** A counting `fs.watch`. */
function countingWatch(): { watch: WatchFn; opened: () => number; closed: () => number } {
  let opened = 0;
  let closed = 0;
  const watch: WatchFn = (root, options, listener) => {
    const watcher = fs.watch(root, options, listener);
    opened += 1;
    const close = watcher.close.bind(watcher);
    watcher.close = () => {
      closed += 1;
      close();
    };
    return watcher;
  };
  return { watch, opened: () => opened, closed: () => closed };
}

interface Harness {
  service: FileService;
  reports: TraceReport[];
  counter: ReturnType<typeof countingWatch>;
}
function newService(): Harness {
  const reports: TraceReport[] = [];
  const counter = countingWatch();
  return {
    service: new FileService({ watch: counter.watch, report: (r) => reports.push(r) }),
    reports,
    counter,
  };
}

/** One window's raw link to the file service: the window host's end is a plain Node port the test
 * reads and writes. */
function rawLink(service: FileService, window: number): { port: NodePort; close(): void } {
  const channel = new MessageChannel();
  service.attachHostLink(window, hostEnd(channel.port2));
  channel.port1.start();
  return { port: channel.port1, close: () => channel.port1.close() };
}

/** Opens the service host's watch on `root` over a raw link, runs `act` once the ready event is in
 * and reads until `stop` holds. */
async function serviceWatch(
  link: { port: NodePort },
  session: string,
  root: string,
  act: () => Promise<void> | void,
  stop: (raw: string) => boolean,
  bound = BOUND,
): Promise<Answer & { refused: boolean }> {
  return new Promise((resolve, reject) => {
    const id = `t${Math.random().toString(16).slice(2)}`;
    let raw = "";
    let acted = false;
    let headers: Record<string, string> = {};
    let status = 0;
    const timer = setTimeout(() => {
      link.port.off("message", onMessage);
      reject(
        new Error(
          `the service host's watch: nothing to stop on in ${bound} ms; read ${JSON.stringify(raw.slice(0, 300))}`,
        ),
      );
    }, bound);
    const onMessage = (m: {
      id?: string;
      ev?: string;
      bytes?: ArrayBuffer;
      head?: { status: number; headers: Array<[string, string]> };
    }): void => {
      if (m.id !== id) return;
      if (m.ev === "refused") {
        clearTimeout(timer);
        link.port.off("message", onMessage);
        resolve({ status: 0, headers, raw, refused: true });
        return;
      }
      if (m.ev === "open" && m.head) {
        status = m.head.status;
        headers = Object.fromEntries(m.head.headers);
        return;
      }
      if (m.ev !== "bytes" || !m.bytes) return;
      raw += Buffer.from(m.bytes).toString("utf8");
      if (!acted && raw.includes("\n\n")) {
        acted = true;
        void Promise.resolve(act()).catch(reject);
      }
      if (stop(raw)) {
        clearTimeout(timer);
        link.port.off("message", onMessage);
        link.port.postMessage({ op: "cancel", id });
        resolve({ status, headers, raw, refused: false });
      }
    };
    link.port.on("message", onMessage);
    link.port.postMessage({ op: "watch", id, session, root });
  });
}

// ── the cases' pieces
// ─────────────────────────────────────────────────────────────────────────────

const frames = (raw: string): string[] =>
  raw
    .split("\n\n")
    .filter((frame) => frame !== "")
    .map((frame) => `${frame}\n\n`);
interface Change {
  path: string;
  change: string;
}
const readyOf = (raw: string): string => frames(raw)[0] ?? "";
const dataFrames = (raw: string): string[] =>
  frames(raw).filter((frame) => frame.startsWith("data: "));
const changesOf = (frame: string): Change[] =>
  (JSON.parse(frame.slice("data: ".length)) as { changes: Change[] }).changes;
const flat = (raw: string): Change[] => dataFrames(raw).flatMap(changesOf);
const sorted = (changes: Change[]): Change[] =>
  [...changes].sort(
    (a, b) =>
      Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)) ||
      Buffer.compare(Buffer.from(a.change), Buffer.from(b.change)),
  );
const seen =
  (path: string) =>
  (raw: string): boolean =>
    flat(raw).some((c) => c.path === path);

/** 652's script of writes: what the watch leaves out first, then what it reports, the last in the
 *  folder the walk reads first. Each change lands whole (written outside and renamed in), so no
 *  walk sees half of one. */
function writeScript({ ws, outside }: Fixture): void {
  writeFileSync(join(ws, ".git", "note"), "git's own\n");
  writeFileSync(join(ws, ".substrate-write-x"), "the server's own temporary file\n");
  for (const [name, text, target] of [
    ["log", "an ignored file is watched\n", "debug.log"],
    ["new", "new\n", "new.md"],
    ["app", "def main():\n    return 22222\n", CHANGED_FILE],
  ] as const) {
    writeFileSync(join(outside, name), text);
    renameSync(join(outside, name), join(ws, target));
  }
  unlinkSync(join(ws, "README.md"));
  writeFileSync(join(outside, "last"), "last\n");
  renameSync(join(outside, "last"), join(ws, "zz_last.txt"));
}

const EXPECTED_CHANGES: Change[] = [
  { path: "README.md", change: "deleted" },
  { path: "debug.log", change: "modified" },
  { path: "new.md", change: "created" },
  { path: CHANGED_FILE, change: "modified" },
  { path: "zz_last.txt", change: "created" },
];
const READY_12 = `event: ready\ndata: ${JSON.stringify({ files: 12, truncated: false })}\n\n`;

/** The facts of a watch answer that are bytes: its head, its ready frame, and each change frame
 * re-encoded from its own JSON. */
function checkAnswer(label: string, answer: Answer, ready: string): void {
  check(
    `${label}: status 200, text/event-stream, no-cache, no buffering`,
    answer.status === 200 &&
      answer.headers["content-type"] === "text/event-stream" &&
      answer.headers["cache-control"] === "no-cache" &&
      answer.headers["x-accel-buffering"] === "no",
    JSON.stringify(answer.headers),
  );
  check(
    `${label}: the ready frame is ${JSON.stringify(ready)}, byte for byte`,
    readyOf(answer.raw) === ready,
    JSON.stringify(readyOf(answer.raw)),
  );
  const data = dataFrames(answer.raw);
  check(
    `${label}: each change frame equals its own JSON re-encoded without spaces`,
    data.length > 0 &&
      data.every(
        (frame) =>
          frame === `data: ${JSON.stringify(JSON.parse(frame.slice(6)))}\n\n` &&
          frame.startsWith('data: {"changes":[{"path":'),
      ),
    `${data.length} frame(s)`,
  );
  check(
    `${label}: each event is sorted by path`,
    data.every(
      (frame) => JSON.stringify(changesOf(frame)) === JSON.stringify(sorted(changesOf(frame))),
    ),
  );
}

/** What a run's answer comes to for the table: the head, the ready frame and the sorted union of
 * its changes. */
const answerHash = (answer: Answer): string =>
  hash(
    JSON.stringify([answer.status, answer.headers, readyOf(answer.raw), sorted(flat(answer.raw))]),
  );

// ── the window host's own routing, as the page's EventSource uses it
// ──────────────────────────────

interface Observed {
  opened: boolean;
  events: SseEvent[];
  end: StreamEnd | null;
}
function routedWatch(
  daemon: DaemonRequests,
  link: ServiceLink,
  session: string,
  act: () => Promise<void> | void,
  stop: (events: SseEvent[]) => boolean,
): Promise<Observed> {
  return new Promise((resolve, reject) => {
    const seenEvents: Observed = { opened: false, events: [], end: null };
    let acted = false;
    const router = routedDaemon(daemon, link);
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `the routed watch: nothing to stop on in ${BOUND} ms; read ${JSON.stringify(
              seenEvents.events
                .map((e) => e.data)
                .join("|")
                .slice(0, 300),
            )}`,
          ),
        ),
      BOUND,
    );
    const handle = router.openStream({
      path: `/api/session/${session}/files/watch`,
      openDeadlineMs: 30_000,
      events: { lastEventId: "" },
      handlers: {
        onOpen: () => {
          seenEvents.opened = true;
        },
        onEnvelope: () => undefined,
        onEvent: (event) => {
          seenEvents.events.push(event);
          if (!acted) {
            acted = true;
            void Promise.resolve(act()).catch(reject);
          }
          if (stop(seenEvents.events)) {
            clearTimeout(timer);
            handle.cancel("the test has what it needs");
            resolve(seenEvents);
          }
        },
        onEnd: (end) => {
          seenEvents.end = end;
          if (end.kind !== "cancelled") {
            clearTimeout(timer);
            resolve(seenEvents);
          }
        },
      },
    });
  });
}

const eventChanges = (events: SseEvent[]): Change[] =>
  events
    .filter((e) => e.type === "message")
    .flatMap((e) => (JSON.parse(e.data) as { changes: Change[] }).changes);

// ── main
// ──────────────────────────────────────────────────────────────────────────────────────────

async function session(workspace: string): Promise<string> {
  const made = await daemonAt(local.baseUrl).post("/api/session", {
    driver: "deterministic",
    workspace,
    make_repository: false,
  });
  return String(made.session_id);
}

async function caseChanges(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-changes-");
  const d = repoWorkspace(join(base, "daemon"));
  const s = repoWorkspace(join(base, "service"));
  const r = repoWorkspace(join(base, "routed"));
  const [sd, ss, sr] = [await session(d.ws), await session(s.ws), await session(r.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const daemonAnswer = await daemonWatch(sd, () => writeScript(d), seen("zz_last.txt"));
  const serviceAnswer = await serviceWatch(
    link,
    ss,
    s.ws,
    () => writeScript(s),
    seen("zz_last.txt"),
  );
  checkAnswer("watch, the daemon", daemonAnswer, READY_12);
  checkAnswer("watch, the service host", serviceAnswer, READY_12);
  const union = (a: Answer): string => JSON.stringify(sorted(flat(a.raw)));
  check(
    "watch: the daemon's changes are 652's five, the walk's leavings out",
    union(daemonAnswer) === JSON.stringify(sorted(EXPECTED_CHANGES)),
    union(daemonAnswer),
  );
  check(
    "watch: the service host's changes equal the daemon's, byte for byte",
    union(serviceAnswer) === union(daemonAnswer),
    union(serviceAnswer),
  );
  check(
    "watch: the ready frame and the head equal the daemon's",
    readyOf(serviceAnswer.raw) === readyOf(daemonAnswer.raw) &&
      JSON.stringify(serviceAnswer.headers) === JSON.stringify(daemonAnswer.headers),
  );
  row(
    "watch",
    "ready, then changes (652: the stream streams ready then the changes)",
    answerHash(daemonAnswer),
    answerHash(serviceAnswer),
  );
  link.close();

  // The same script through the window host's routing: the page's EventSource sees the events the
  // daemon's stream gave a window host.
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  svc.service.attachHostLink(2, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  const routed = await routedWatch(
    real,
    hostLink,
    sr,
    () => writeScript(r),
    (events) => eventChanges(events).some((c) => c.path === "zz_last.txt"),
  );
  const readyEvent = routed.events[0];
  check(
    "watch, routed by the window host: the page's EventSource opens, then reads `ready` first with the daemon's data",
    routed.opened &&
      readyEvent?.type === "ready" &&
      readyEvent.data === JSON.stringify({ files: 12, truncated: false }),
    JSON.stringify(readyEvent),
  );
  check(
    "watch, routed: the changes it reads are the daemon's, sorted",
    JSON.stringify(sorted(eventChanges(routed.events))) === union(daemonAnswer),
    JSON.stringify(eventChanges(routed.events)),
  );
  check(
    "watch, routed: no event carries an id or a type other than ready and message",
    routed.events.every(
      (e) => (e.type === "ready" || e.type === "message") && e.lastEventId === "",
    ),
  );
  const daemonEvents = new SseParser().push(Buffer.from(daemonAnswer.raw));
  check(
    "watch, routed: the events equal what the daemon's own bytes parse to, by type and data",
    JSON.stringify(sorted(eventChanges(routed.events))) ===
      JSON.stringify(sorted(eventChanges(daemonEvents))) &&
      daemonEvents[0]?.data === readyEvent?.data,
  );
  row(
    "watch",
    "the page's events through the window host",
    hash(JSON.stringify(sorted(eventChanges(daemonEvents)))),
    hash(JSON.stringify(sorted(eventChanges(routed.events)))),
  );

  // The tags the service host reports.
  await sleep(100);
  const opened = svc.reports.filter((x) => x.name === Signal.FILES_WATCH_OPENED);
  check(
    "watch: FILES_WATCH_OPENED is reported with the session, 12 files and not truncated (652's pin)",
    opened.some(
      (x) =>
        x.window === 1 &&
        x.name === Signal.FILES_WATCH_OPENED &&
        x.payload.session_id === ss &&
        x.payload.files === 12 &&
        !x.payload.truncated,
    ),
    JSON.stringify(opened),
  );
  const closedTag = svc.reports.filter(
    (x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1,
  );
  check(
    "watch: FILES_WATCH_CLOSED is reported when the stream is cancelled, counting the change events it sent",
    closedTag.length === 1 &&
      closedTag[0].name === Signal.FILES_WATCH_CLOSED &&
      closedTag[0].payload.change_events === dataFrames(serviceAnswer.raw).length,
    JSON.stringify(closedTag),
  );
  channel.port1.close();
  real.destroy();
}

async function casePing(): Promise<void> {
  const base = scratchDir("fsp-ping-");
  const d = repoWorkspace(join(base, "daemon"));
  const s = repoWorkspace(join(base, "service"));
  const [sd, ss] = [await session(d.ws), await session(s.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const quiet = (raw: string): boolean => raw.includes(PING_FRAME);
  const t0 = Date.now();
  const [daemonAnswer, serviceAnswer] = await Promise.all([
    daemonWatch(sd, () => undefined, quiet, 30_000),
    serviceWatch(link, ss, s.ws, () => undefined, quiet, 30_000),
  ]);
  const took = Date.now() - t0;
  check(
    "watch, quiet: after 15 s the daemon writes `: ping` and nothing before it but the ready frame",
    daemonAnswer.raw === READY_12 + PING_FRAME,
    JSON.stringify(daemonAnswer.raw),
  );
  check(
    "watch, quiet: the service host writes the same bytes",
    serviceAnswer.raw === daemonAnswer.raw,
    JSON.stringify(serviceAnswer.raw),
  );
  check(
    "watch, quiet: both pinged at 15 s or after (the daemon within its next 0.5 s poll)",
    took >= 14_900 && took < 20_000,
    `${took} ms`,
  );
  row(
    "watch",
    "a quiet stream: the ping comment at 15 s",
    hash(daemonAnswer.raw),
    hash(serviceAnswer.raw),
  );
  link.close();
}

async function caseCap(): Promise<void> {
  const base = scratchDir("fsp-cap-");
  const make = (name: string): { ws: string } => {
    const ws = join(base, name);
    mkdirSync(ws, { recursive: true });
    for (let n = 0; n <= 20_000; n++) writeFileSync(join(ws, `f${String(n).padStart(5, "0")}`), "");
    return { ws };
  };
  const d = make("daemon");
  const s = make("service");
  const [sd, ss] = [await session(d.ws), await session(s.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const READY_CUT = `event: ready\ndata: ${JSON.stringify({ files: 20_000, truncated: true })}\n\n`;
  // f20000 is the 20,001st file in walk order and is not in the snapshot; f19999 is the last that
  // is. Touching the dropped one first must report nothing; touching the kept one reports it, and
  // the later event proves the earlier write was seen and ignored.
  const touch = (root: string) => async (): Promise<void> => {
    writeFileSync(join(root, "f20000"), "dropped");
    await sleep(1_500);
    writeFileSync(join(root, "f19999"), "kept");
  };
  const daemonAnswer = await daemonWatch(sd, touch(d.ws), seen("f19999"), 60_000);
  const serviceAnswer = await serviceWatch(link, ss, s.ws, touch(s.ws), seen("f19999"), 60_000);
  check(
    "watch, 20,001 files: the daemon says 20,000 and truncated",
    readyOf(daemonAnswer.raw) === READY_CUT,
    readyOf(daemonAnswer.raw),
  );
  check(
    "watch, 20,001 files: the service host says the same, byte for byte",
    readyOf(serviceAnswer.raw) === READY_CUT,
    readyOf(serviceAnswer.raw),
  );
  const only = (a: Answer): string => JSON.stringify(sorted(flat(a.raw)));
  check(
    "watch, 20,001 files: a change to the dropped file reports nothing and to the kept one reports it, on both sides",
    only(daemonAnswer) === only(serviceAnswer) &&
      only(serviceAnswer) === JSON.stringify([{ path: "f19999", change: "modified" }]),
    only(serviceAnswer),
  );
  row(
    "watch",
    "a tree past 20,000 files (652: the walk stops at 20000 and says so)",
    answerHash(daemonAnswer),
    answerHash(serviceAnswer),
  );
  link.close();
}

async function caseOddTree(): Promise<void> {
  const base = scratchDir("fsp-odd-");
  const make = (name: string): string => {
    const ws = join(base, name);
    const other = join(base, `${name}-other`);
    mkdirSync(join(other, "inner"), { recursive: true });
    writeFileSync(join(other, "inner", "x.txt"), "x");
    mkdirSync(join(ws, "sub", "deep"), { recursive: true });
    mkdirSync(join(ws, ".git", "objects"), { recursive: true });
    mkdirSync(join(ws, ".substrate-write-dir"), { recursive: true });
    put(ws, {
      "a.txt": "a",
      "Z.txt": "z",
      "é.txt": "e",
      "日本.txt": "j",
      "😀.txt": "s",
      "sub/.git": "gitdir: elsewhere\n",
      "sub/deep/c.txt": "c",
      ".git/config": "ignored",
      ".git/objects/o": "ignored",
      ".substrate-write-dir/inside.txt": "counted",
      ".substrate-write-file": "left out",
    });
    symlinkSync(join(other, "inner"), join(ws, "link_dir"));
    symlinkSync(join(other, "inner"), join(ws, "sub", ".git-link"));
    symlinkSync(join(other, "inner"), join(ws, "sub", "deep", ".git"));
    symlinkSync(join(base, "no-such-target"), join(ws, "broken"));
    return ws;
  };
  const d = make("daemon");
  const s = make("service");
  const [sd, ss] = [await session(d), await session(s)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const any = (raw: string): boolean => raw.includes("\n\n");
  const daemonAnswer = await daemonWatch(sd, () => undefined, any);
  const serviceAnswer = await serviceWatch(link, ss, s, () => undefined, any);
  check(
    "watch, an odd tree: the same ready frame (links listed and not followed, `.git` folders out, a `.git` file in)",
    readyOf(serviceAnswer.raw) === readyOf(daemonAnswer.raw),
    `daemon ${JSON.stringify(readyOf(daemonAnswer.raw))}, service ${JSON.stringify(readyOf(serviceAnswer.raw))}`,
  );
  row(
    "watch",
    "an odd tree: links, .git file and folder, temporary names, non-ASCII",
    hash(readyOf(daemonAnswer.raw)),
    hash(readyOf(serviceAnswer.raw)),
  );
  link.close();
}

async function caseRefusals(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-refuse-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const svc = newService();
  const channel = new MessageChannel();
  svc.service.attachHostLink(1, hostEnd(channel.port2));
  const hostLink = new ServiceLink();
  hostLink.attach(hostEnd(channel.port1));
  const asked: string[] = [];
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const counting = {
    request: real.request.bind(real),
    openStream: (spec: Parameters<DaemonRequests["openStream"]>[0]) => {
      asked.push(spec.path);
      return real.openStream(spec);
    },
  };
  for (const [what, id] of [
    ["a session the daemon does not know", "s_nope"],
    ["a workspace that is gone", sid],
  ] as const) {
    const direct = await daemonAt(local.baseUrl).call("GET", `/api/session/${id}/files/watch`);
    asked.length = 0;
    const end = await new Promise<StreamEnd>((resolve) => {
      routedDaemon(counting, hostLink).openStream({
        path: `/api/session/${id}/files/watch`,
        openDeadlineMs: 30_000,
        events: { lastEventId: "" },
        handlers: { onOpen: () => undefined, onEnvelope: () => undefined, onEnd: resolve },
      });
    });
    check(
      `watch, ${what}: the daemon refuses it with 404 and its text; the window host asks the daemon for the watch and the stream fails with that status`,
      direct.status === 404 &&
        end.kind === "failed" &&
        end.status === 404 &&
        asked.length === 1 &&
        asked[0] === `/api/session/${id}/files/watch`,
      `direct ${direct.status} ${direct.text}; routed ${end.kind === "failed" ? `failed ${end.status}` : end.kind}; asked ${JSON.stringify(asked)}`,
    );
    row(
      "watch",
      `refusal: ${what}`,
      hash(`${direct.status} ${direct.text}`),
      hash(`${end.kind === "failed" ? end.status : end.kind} ${direct.text}`),
    );
  }
  check(
    "watch, refused: the service host held no watch for either",
    svc.service.stats().watchers === 0 && svc.counter.opened() === 0,
  );
  channel.port1.close();
  real.destroy();
}

async function caseSharing(): Promise<void> {
  const base = scratchDir("fsp-share-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const svc = newService();
  const first = rawLink(svc.service, 1);
  const second = rawLink(svc.service, 2);
  const target = join(f.ws, "shared.txt");
  const one = serviceWatch(first, sid, f.ws, () => undefined, seen("shared.txt"));
  const two = serviceWatch(second, sid, f.ws, () => undefined, seen("shared.txt"));
  await until(() => svc.service.stats().subscribers === 2, "both windows subscribed");
  const stats = svc.service.stats();
  check(
    "sharing: two windows watching one workspace hold one watch (fs.watch counted)",
    stats.watchers === 1 && svc.counter.opened() === 1,
    `watchers ${stats.watchers}, fs.watch opened ${svc.counter.opened()}, subscribers ${stats.subscribers}`,
  );
  writeFileSync(target, "shared\n");
  const [a, b] = await Promise.all([one, two]);
  check(
    "sharing: each window's stream reports the change, equal to the other's",
    JSON.stringify(sorted(flat(a.raw))) === JSON.stringify(sorted(flat(b.raw))) &&
      flat(a.raw).some((c) => c.path === "shared.txt"),
  );
  await until(() => svc.service.stats().subscribers === 0, "both streams cancelled");
  check(
    "sharing: the last window to leave closes the fs.watch",
    svc.service.stats().watchers === 0 && svc.counter.closed() === 1,
    `fs.watch closed ${svc.counter.closed()}`,
  );
  // A window's link that closes under an open watch ends it and reports its closing tag; the other
  // window's watch goes on.
  const kept = serviceWatch(second, sid, f.ws, () => undefined, seen("after.txt"));
  const lost = new Promise<string>((resolve) => {
    const id = "lost1";
    const listener = (m: { id?: string; ev?: string }): void => {
      if (m.id === id && m.ev === "bytes") {
        first.port.off("message", listener);
        resolve("open");
      }
    };
    first.port.on("message", listener);
    first.port.postMessage({ op: "watch", id, session: sid, root: f.ws });
  });
  await lost;
  await until(() => svc.service.stats().subscribers === 2, "two subscribers again");
  const before = svc.reports.filter(
    (x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1,
  ).length;
  first.close();
  await until(() => svc.service.stats().subscribers === 1, "the closed link's watch ended");
  check(
    "sharing: a link that closes ends its watch and reports FILES_WATCH_CLOSED for its window; the other window's watch stays open",
    svc.reports.filter((x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1).length ===
      before + 1 &&
      svc.service.stats().watchers === 1 &&
      svc.counter.closed() === 1,
  );
  writeFileSync(join(f.ws, "after.txt"), "after\n");
  const survivor = await kept;
  check(
    "sharing: the window that stayed still sees changes after the other left",
    flat(survivor.raw).some((c) => c.path === "after.txt"),
  );
  second.close();
  await until(() => svc.service.stats().watchers === 0, "every link closed");
  check(
    "sharing: with every link closed no fs.watch is left",
    svc.counter.opened() === svc.counter.closed(),
    `opened ${svc.counter.opened()}, closed ${svc.counter.closed()}`,
  );
}

async function until(read: () => boolean, what: string, bound = 10_000): Promise<void> {
  const end = Date.now() + bound;
  while (!read()) {
    if (Date.now() > end) throw new Error(`never happened: ${what}`);
    await sleep(20);
  }
}

async function caseLinks(daemonSocket: string): Promise<void> {
  // The window host's routing when the service link is missing and when it closes under an open
  // watch.
  const base = scratchDir("fsp-links-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const svc = newService();
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const ended: Observed = { opened: false, events: [], end: null };
  routedDaemon(real, hostLink).openStream({
    path: `/api/session/${sid}/files/watch`,
    openDeadlineMs: 30_000,
    events: { lastEventId: "" },
    handlers: {
      onOpen: () => {
        ended.opened = true;
      },
      onEnvelope: () => undefined,
      onEvent: (e) => ended.events.push(e),
      onEnd: (end) => {
        ended.end = end;
      },
    },
  });
  await sleep(300);
  check(
    "links: with no link to the service host the request waits for one and asks the daemon for no watch",
    !ended.opened && ended.end === null && !hostLink.linked,
  );
  const channel = new MessageChannel();
  svc.service.attachHostLink(1, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  await until(
    () => ended.opened && ended.events.length > 0,
    "the watch opened once a link arrived",
  );
  check(
    "links: once a link arrives the waiting request opens its watch and reads `ready`",
    ended.events[0]?.type === "ready",
  );
  channel.port2.close();
  await until(() => ended.end !== null, "the stream ended when its link closed");
  check(
    "links: a link that closes ends the stream as a cut socket ends it (an error, not a cancel), which the page answers by reconnecting",
    ended.end?.kind === "error" && !hostLink.linked,
    JSON.stringify(ended.end),
  );
  await until(() => svc.service.stats().watchers === 0, "the service host let go of the watch");
  real.destroy();
}

function checkIgnored(): void {
  // The events the walk leaves out start no walk; one that could matter does.
  const ignored = (name: string | null): boolean =>
    name !== null && name !== "" && name.split("/").slice(0, -1).includes(".git");
  check(
    "ignoredEvent's rule names `.git` parents, not a last component",
    ignored(".git/x") && !ignored(".git") && !ignored("a/.git"),
  );
}

/** The floor under FSEvents: a watch whose `fs.watch` reports nothing still finds a change, by the
 * 0.5 s walk the daemon's own poll made. */
async function caseFloor(): Promise<void> {
  const base = scratchDir("fsp-floor-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const deaf: WatchFn = (root, options) => fs.watch(root, options, () => undefined);
  const service = new FileService({ watch: deaf, report: () => undefined });
  const link = rawLink(service, 1);
  const began = Date.now();
  const answer = await serviceWatch(
    link,
    sid,
    f.ws,
    () => {
      writeFileSync(join(f.ws, "unannounced.txt"), "x\n");
    },
    seen("unannounced.txt"),
    3_000,
  );
  check(
    "watch floor: with no fs.watch event, the change is reported within 3 s by the periodic walk",
    flat(answer.raw).some((c) => c.path === "unannounced.txt"),
    `${Date.now() - began} ms`,
  );
  link.close();
}

// ── the read group (sprint 713): /file, /lines, /bytes
// ────────────────────────────────────────────

/** What an answerer gave a read: the status line's number and phrase, the three headers the
 * daemon's `send` writes, and the body's bytes. */
interface Raw {
  status: number;
  statusText: string;
  type: string;
  cache: string;
  length: string;
  body: Buffer;
}

/** The same request line the window host sends: the WHATWG parse of the path, as `requestTarget`
 * makes it. */
const targetOf = (target: string): { path: string; query: string } => {
  const url = new URL(target, "http://daemon.invalid");
  return {
    path: url.pathname + url.search,
    query: url.search.startsWith("?") ? url.search.slice(1) : "",
  };
};

/** One GET to the daemon over its TCP port, every byte of the answer kept. */
const daemonGet = (target: string): Promise<Raw> => daemonCall(target);

/** One request to the daemon over its TCP port (a POST carries a JSON body), every byte of the
 * answer kept. */
function daemonCall(
  target: string,
  method: "GET" | "POST" | "PUT" = "GET",
  body?: string,
): Promise<Raw> {
  const base = new URL(local.baseUrl);
  return new Promise((resolve, reject) => {
    const headers =
      body === undefined
        ? {}
        : { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)) };
    const req = http.request(
      { host: base.hostname, port: base.port, path: targetOf(target).path, method, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            statusText: res.statusMessage ?? "",
            type: String(res.headers["content-type"] ?? ""),
            cache: String(res.headers["cache-control"] ?? ""),
            length: String(res.headers["content-length"] ?? ""),
            body: Buffer.concat(chunks),
          }),
        );
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

const rawOf = (result: Awaited<ReturnType<DaemonRequests["request"]>>): Raw => {
  if (result.kind !== "response") throw new Error(`the request ended ${result.kind}`);
  const head = (name: string): string => {
    const value = result.headers[name];
    return Array.isArray(value) ? value.join(", ") : (value ?? "");
  };
  return {
    status: result.status,
    statusText: result.statusText,
    type: head("content-type"),
    cache: head("cache-control"),
    length: head("content-length"),
    body: result.body,
  };
};

const sameAnswer = (a: Raw, b: Raw): boolean =>
  a.status === b.status &&
  a.statusText === b.statusText &&
  a.type === b.type &&
  a.cache === b.cache &&
  a.length === b.length &&
  a.body.equals(b.body);
const answerHashOf = (a: Raw): string =>
  hash(`${a.status} ${a.statusText} ${a.type} ${a.cache} ${a.length}\n`) + hash(a.body);

/** A read posted over a raw link: the service host's answer built as the window host builds it, or
 * null when the service host refused. */
async function rawRead(
  link: { port: NodePort },
  route: string,
  session: string,
  root: string,
  query: string,
  body?: string,
): Promise<Raw | null> {
  return new Promise((resolve, reject) => {
    const id = `r${Math.random().toString(16).slice(2)}`;
    const timer = setTimeout(() => {
      link.port.off("message", onMessage);
      reject(new Error(`the read of ${route} never answered`));
    }, 30_000);
    const onMessage = (m: {
      id?: string;
      ev?: string;
      status?: number;
      statusText?: string;
      headers?: Array<[string, string]>;
      bytes?: ArrayBuffer;
    }): void => {
      if (m.id !== id) return;
      clearTimeout(timer);
      link.port.off("message", onMessage);
      if (m.ev === "refused") {
        resolve(null);
        return;
      }
      const head = (name: string): string =>
        (m.headers ?? []).find(([key]) => key === name)?.[1] ?? "";
      resolve({
        status: m.status ?? 0,
        statusText: m.statusText ?? "",
        type: head("content-type"),
        cache: head("cache-control"),
        length: head("content-length"),
        body: Buffer.from(m.bytes ?? new ArrayBuffer(0)),
      });
    };
    link.port.on("message", onMessage);
    link.port.postMessage({
      op: "read",
      id,
      route,
      session,
      root,
      query,
      ...(body === undefined ? {} : { body }),
    });
  });
}

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const utf16 = (text: string, bigEndian: boolean, mark = true): Buffer => {
  const le = Buffer.from(text, "utf16le");
  const body = bigEndian ? Buffer.from(le).swap16() : le;
  return mark ? Buffer.concat([Buffer.from(bigEndian ? [0xfe, 0xff] : [0xff, 0xfe]), body]) : body;
};
const rows = (count: number): string =>
  Array.from({ length: count }, (_, i) => `row ${i}\n`).join("");

/** Files the read group's 652 cases do not reach: every encoding and ending, odd names and text,
 *  links, a whole-second modified time, lines past 64 KiB, and files that cross the scan's 1 MiB
 *  blocks. */
const READ_EXTRAS: Record<string, string | Buffer> = {
  "bom.txt": Buffer.concat([BOM, Buffer.from("bom text é\n")]),
  "bom_bad.txt": Buffer.concat([BOM, Buffer.from([0x61, 0xe3, 0x81, 0x0a, 0x62, 0xff, 0x0a])]),
  "crlf.txt": "a\r\nb\r\nc\r\n",
  "mixed.txt": "a\r\nb\nc\n",
  "empty.txt": "",
  "no_break.txt": "one line",
  "odd name é 日本 😀.txt":
    'quote " backslash \\ tab \t ctl \u0001 \u001f del \u007f ls   solidus / end\n',
  "日本.txt": "日本\n",
  "a b.txt": "space\n",
  "le16.txt": utf16("hi\nthere\r\nlast", false),
  "be16.txt": utf16("hi\nthere\r\nlast", true),
  "be16_pair.txt": utf16("a😀b\nc", true),
  "odd16.txt": Buffer.concat([utf16("ab", false), Buffer.from([0x63])]),
  "lone16.txt": Buffer.from([0xff, 0xfe, 0x3d, 0xd8, 0x0a, 0x00]),
  "lone16_text.txt": Buffer.from([0xff, 0xfe, 0x61, 0x00, 0x3d, 0xd8, 0x61, 0x00, 0x0a, 0x00]),
  "nul_late.txt": `${"a".repeat(9000)}\u0000z\n`,
  "bad_late.txt": Buffer.concat([Buffer.from("a".repeat(9000)), Buffer.from([0xff, 0x0a])]),
  "rows.txt": rows(200_000),
  "rows16.txt": utf16(rows(120_000), false),
  "straddle.txt": `${"a".repeat((1 << 20) - 1)}é\ntail\n`,
  "bad_after_block.txt": Buffer.concat([
    Buffer.from("a\n".repeat(600_000)),
    Buffer.from([0xff, 0x0a]),
  ]),
  "long_cjk.txt": `${"日".repeat(30_000)}\nshort\n`,
  "long_exact.txt": `${"b".repeat(65_536)}\nnext\n`,
  "long_one_over.txt": `${"b".repeat(65_537)}\nnext\n`,
  "long_pair16.txt": utf16(`${"a".repeat(32_767)}😀tail\nshort`, false),
  "long_wide16.txt": utf16(`${"é".repeat(40_000)}\nshort\n`, true),
  "whole_mtime.txt": "a file with a whole-second modified time\n",
  "frac_mtime.txt": "a file with a fractional modified time\n",
  "src/deeper/z.txt": "z\n",
  "long.txt": `${"a".repeat(70_000)}\nshort\n`,
  "big.bin": Buffer.from(Array.from({ length: 256 * 1200 }, (_, i) => i % 256)),
};

/** Links inside the workspace, outside it, broken and circular. */
function readLinks(ws: string, outside: string): void {
  symlinkSync("README.md", join(ws, "link_file"));
  symlinkSync("src", join(ws, "link_dir"));
  symlinkSync(join(ws, "README.md"), join(ws, "link_abs"));
  symlinkSync(join(outside, "secret.txt"), join(ws, "link_secret"));
  symlinkSync("nowhere", join(ws, "link_broken"));
  symlinkSync("link_loop", join(ws, "link_loop"));
  fs.utimesSync(join(ws, "whole_mtime.txt"), 1_700_000_000, 1_700_000_000);
  fs.utimesSync(join(ws, "frac_mtime.txt"), 1_700_000_000.123456, 1_700_000_000.123456);
}

/** Who answers a case: the service host (`serves`), the daemon because it refuses the request
 *  (`refuses`: a 400 or a 404 with its own text and tag), the daemon because it cannot read the
 *  folder (`faults`: a 500 that names the error), or the daemon because the service host does not
 *  read the request as Python does (`delegates`: a number, a pattern or a name Python reads that
 *  the host does not). */
interface ReadCase {
  name: string;
  target: string;
  kind: "serves" | "refuses" | "delegates" | "faults";
  method?: "POST";
  body?: string;
}
const CASE_SESSION = "{sid}";

/** The 652 cases for the three routes, then every shape the port itself must read as Python does.
 */
function readCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  return [...fileCases(make("file")), ...lineCases(make("lines")), ...byteCases(make("bytes"))];
}

type Make = (query: string, name?: string, kind?: ReadCase["kind"]) => ReadCase;

function fileCases(f: Make): ReadCase[] {
  const ok = [
    "README.md",
    "latin.txt",
    "utf16.txt",
    "src/deep/nested/util.py",
    CHANGED_FILE,
    "debug.log",
    "bom.txt",
    "bom_bad.txt",
    "crlf.txt",
    "mixed.txt",
    "empty.txt",
    "no_break.txt",
    "le16.txt",
    "be16.txt",
    "be16_pair.txt",
    "odd16.txt",
    "lone16.txt",
    "lone16_text.txt",
    "nul_late.txt",
    "bad_late.txt",
    "whole_mtime.txt",
    "frac_mtime.txt",
    "rows.txt",
    "long_cjk.txt",
    "link_file",
    "link_abs",
    "link_dir/app.py",
    "link_dir/../README.md",
    "link_out/../ws/README.md",
    "./README.md",
    "src//app.py",
    "src/../README.md",
    "README.md/",
    "src/./app.py",
    "日本.txt",
    "a b.txt",
    "odd name é 日本 😀.txt",
  ];
  return [
    ...ok.map((rel) => f(`?path=${encodeURIComponent(rel).replaceAll("%2F", "/")}`, rel)),
    f("?path=%E6%97%A5%E6%9C%AC.txt", "percent-encoded"),
    f("?path=a+b.txt", "plus is a space"),
    f("?path=README.md&path=src/app.py", "the first path wins"),
    f("?path=data/pic.bin", "binary"),
    f("?path=data/pic.bin&as=latin-1", "binary as latin-1"),
    f("?path=README.md&as=latin-1", "text as latin-1"),
    f("?path=README.md&as=", "as is blank"),
    f("?path=README.md&as=utf-8", "as is another value"),
    f("?path=nope.txt", "nope", "refuses"),
    f("?path=src", "a folder", "refuses"),
    f("", "no path", "refuses"),
    f("?path=", "a blank path", "refuses"),
    f("?PATH=README.md", "a name in capitals", "refuses"),
    f("?path=../outside/secret.txt", "outside", "refuses"),
    f("?path=link_out/secret.txt", "through a link out", "refuses"),
    f("?path=link_secret", "a link to a file outside", "refuses"),
    f("?path=/etc/passwd", "absolute", "refuses"),
    f("?path=a%00b", "a NUL", "refuses"),
    f("?path=link_broken", "a broken link", "refuses"),
    f("?path=link_loop", "a link to itself", "refuses"),
    f("?path=README.md/x", "a file as a folder", "refuses"),
    f("?path=..", "the parent", "refuses"),
    f("?path=.", "the folder itself", "refuses"),
  ];
}

function lineCases(l: Make): ReadCase[] {
  const pages = [
    "big_lines.txt&from=2&count=3",
    "big_lines.txt&count=5000",
    "big_lines.txt&from=9999",
    "big_lines.txt&from=1500&count=50",
    "big_lines.txt&from=1024&count=2",
    "big_lines.txt&from=2500&count=3",
    "big_lines.txt&from=2501",
    "big_lines.txt&count=0",
    "big_lines.txt&from=%2B3&count=%2B2",
    "big_lines.txt&from=007&count=2",
    "latin.txt",
    "utf16.txt",
    "data/pic.bin&count=1",
    "long.txt",
    "bom.txt",
    "bom_bad.txt",
    "crlf.txt",
    "mixed.txt",
    "empty.txt",
    "no_break.txt",
    "le16.txt",
    "be16.txt",
    "be16_pair.txt",
    "odd16.txt",
    "lone16.txt",
    "lone16_text.txt",
    "nul_late.txt",
    "bad_late.txt",
    "straddle.txt",
    "bad_after_block.txt&from=599998&count=5",
    "rows.txt&from=150000&count=3",
    "rows.txt&from=199999&count=5",
    "rows.txt&from=1023&count=3",
    "rows.txt&from=2047&count=2",
    "rows16.txt&from=100000&count=3",
    "rows16.txt&from=119999&count=5",
    "rows16.txt&from=1024&count=2",
    "long_cjk.txt",
    "long_exact.txt",
    "long_one_over.txt",
    "long_pair16.txt",
    "long_wide16.txt",
    "link_file",
    "link_dir/app.py",
    "src/../big_lines.txt&from=5&count=2",
  ];
  return [
    ...pages.map((query) => l(`?path=${query}`, query)),
    l(
      "?path=big_lines.txt&from=99999999999999999999&count=2",
      "from past a safe integer",
      "delegates",
    ),
    l("?path=big_lines.txt&count=99999999999999999999", "count past a safe integer", "delegates"),
    l("?path=big_lines.txt&from=-1", "from -1", "refuses"),
    l("?path=big_lines.txt&count=-1", "count -1", "refuses"),
    l("?path=big_lines.txt&from=x", "from x", "refuses"),
    l("?path=big_lines.txt&count=1.5", "count 1.5", "refuses"),
    l("?path=big_lines.txt&from=%201", "from with a space", "delegates"),
    l("?path=big_lines.txt&from=1_0", "from with an underscore", "delegates"),
    l("?path=nope.txt", "nope", "refuses"),
    l("?path=src", "a folder", "refuses"),
    l("", "no path", "refuses"),
    l("?path=../outside/secret.txt", "outside", "refuses"),
    l("?path=link_loop", "a link to itself", "refuses"),
  ];
}

function byteCases(b: Make): ReadCase[] {
  return [
    b("?path=data/pic.bin&offset=2&length=4"),
    b("?path=data/pic.bin&offset=0&length=0"),
    b("?path=data/pic.bin&offset=250&length=99"),
    b("?path=data/pic.bin&offset=999&length=5"),
    b("?path=README.md", "README.md whole"),
    b("?path=big.bin&offset=100&length=99999999"),
    b("?path=big.bin&offset=262144&length=262144"),
    b("?path=big.bin&offset=307100&length=262144"),
    b("?path=utf16.txt&length=3"),
    b("?path=le16.txt&offset=%2B1&length=2"),
    b("?path=README.md&offset=007&length=003"),
    b(
      "?path=README.md&offset=99999999999999999999&length=5",
      "offset past a safe integer",
      "delegates",
    ),
    b("?path=README.md&length=99999999999999999999", "length past a safe integer", "delegates"),
    b("?path=link_file&length=8"),
    b("?path=rows.txt&offset=1000000&length=100"),
    b("?path=README.md&offset=-1", "offset -1", "refuses"),
    b("?path=README.md&length=-1", "length -1", "refuses"),
    b("?path=README.md&offset=x", "offset x", "refuses"),
    b("?path=README.md&length=2.5", "length 2.5", "refuses"),
    b("?path=nope", "nope", "refuses"),
    b("", "no path", "refuses"),
    b("?path=src", "a folder", "refuses"),
    b("?path=../outside/secret.txt", "outside", "refuses"),
    b("?path=link_secret", "a link out", "refuses"),
  ];
}

interface ReadWorld {
  fixture: Fixture;
  session: string;
  service: Harness;
  link: { port: NodePort; close(): void };
  asked: string[];
  routed: ReturnType<typeof routedDaemon>;
}

/** The route names of the service host's read op, from the request's path: `files/list` is `list`,
 * `files/find` is `find`, `files` is `files`. */
const ROUTE_PATH =
  /\/api\/session\/[^/?]+\/(files\/list|files\/find|files|file|lines|bytes|diff|search\/replace|search)(\?|$)/;
const ROUTE_NAMES: Record<string, string> = {
  "files/list": "list",
  "files/find": "find",
  "search/replace": "replace",
};
function routeOf(target: string): string {
  const named = ROUTE_PATH.exec(target)?.[1] ?? "";
  return ROUTE_NAMES[named] ?? named;
}

/** The first value of a query name that is not blank, as Python's `parse_qs(...)[name][0]` has it.
 */
const firstValue = (query: URLSearchParams, name: string): string | undefined =>
  query.getAll(name).find((value) => value !== "");

/** The listing group's tag from the daemon's own answer: the payload the daemon's trace would hold.
 */
function expectedListing(
  route: string,
  session: string,
  body: Record<string, unknown>,
  query: URLSearchParams,
): { name: Signal; payload: Record<string, unknown> } | null {
  const count = (field: string): number => (body[field] as unknown[]).length;
  if (route === "files")
    return {
      name: Signal.FILES_LISTED,
      payload: { session_id: session, entries: count("entries") },
    };
  if (route === "list")
    return {
      name: Signal.FILES_LISTED_ALL,
      payload: {
        session_id: session,
        files: count("files"),
        truncated: body.truncated,
        unreadable: body.unreadable,
      },
    };
  if (route !== "find") return null;
  const fuzzy = firstValue(query, "fuzzy") === "1";
  const length = Array.from(firstValue(query, "q") ?? "").length;
  return {
    name: Signal.FILES_FOUND,
    payload: {
      session_id: session,
      fuzzy,
      name_length: length,
      files: count("files"),
      folders: count("folders"),
      truncated: body.truncated,
      unreadable: body.unreadable,
    },
  };
}

/** The diff's tag from the daemon's own answer: a one-file read counts its hunks (`files` is 1 when
 *  there are any), a whole read counts its files, and the repositories of a plain workspace's read.
 */
function expectedDiff(
  session: string,
  body: Record<string, unknown>,
): { name: Signal; payload: Record<string, unknown> } {
  const hunks = body.hunks as unknown[] | undefined;
  if (hunks !== undefined)
    return {
      name: Signal.DIFF_READ,
      payload: {
        session_id: session,
        base: body.base,
        files: hunks.length > 0 ? 1 : 0,
        hunks: hunks.length,
      },
    };
  const repositories =
    body.base === DiffReadBase.REPOSITORIES
      ? { repositories: (body.repos as unknown[]).length }
      : {};
  return {
    name: Signal.DIFF_READ,
    payload: {
      session_id: session,
      base: body.base,
      files: (body.files as unknown[]).length,
      ...repositories,
    },
  };
}

const flagOn = (value: unknown): boolean => value === true || value === "1";

/** The JSON object a harness request sent, or {} for a body that is not one. */
function sentObject(request: string | undefined): Record<string, unknown> {
  const parsed = request === undefined || request === "" ? null : (JSON.parse(request) as unknown);
  return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

/** The search group's tag from the daemon's own answer and the request the harness sent: the
 * payload the daemon's trace would hold. */
function expectedSearch(
  route: string,
  session: string,
  body: Record<string, unknown>,
  query: URLSearchParams,
  request: string | undefined,
): { name: Signal; payload: Record<string, unknown> } {
  const sent = sentObject(request);
  if (route === "replace") {
    const scope =
      sent.index !== undefined && sent.index !== null ? "one" : sent.path ? "file" : "all";
    return {
      name: Signal.FILES_REPLACE_PREPARED,
      payload: {
        session_id: session,
        scope,
        files: (body.files as unknown[]).length,
        replaced: body.replaced,
      },
    };
  }
  const flag = (name: string): boolean =>
    request === undefined ? firstValue(query, name) === "1" : flagOn(sent[name]);
  const payload = {
    session_id: session,
    regex: flag("regex"),
    word: flag("word"),
    files: (body.files as unknown[]).length,
    lines: body.lines,
    matches: body.matches,
    truncated: body.truncated,
    buffers: body.buffers,
    unreadable: body.unreadable,
    names: (body.names as unknown[]).length,
  };
  return { name: Signal.FILES_SEARCHED, payload };
}

/** The tag a success reports, from the daemon's own answer: the payload the daemon's trace would
 * hold. */
function expectedReport(
  route: string,
  session: string,
  daemon: Raw,
  query: URLSearchParams,
  request?: string,
): { name: Signal; payload: Record<string, unknown> } | null {
  if (daemon.status !== 200) return null;
  const body = JSON.parse(daemon.body.toString("utf8")) as Record<string, unknown>;
  if (route === "search" || route === "replace")
    return expectedSearch(route, session, body, query, request);
  if (route === "files" || route === "list" || route === "find")
    return expectedListing(route, session, body, query);
  return expectedRead(route, session, body, query);
}

/** The read group's and the diff group's tag from the daemon's own answer. */
function expectedRead(
  route: string,
  session: string,
  body: Record<string, unknown>,
  query: URLSearchParams,
): { name: Signal; payload: Record<string, unknown> } {
  if (route === "diff") return expectedDiff(session, body);
  if (route === "file")
    return {
      name: Signal.FILE_READ,
      payload: {
        session_id: session,
        bytes: body.size,
        encoding:
          body.encoding === "utf-8-bom" ? "utf8_bom" : String(body.encoding).replace("-", ""),
      },
    };
  if (route === "lines")
    return {
      name: Signal.FILE_LINES_READ,
      payload: { session_id: session, from: body.from, count: (body.lines as unknown[]).length },
    };
  return {
    name: Signal.FILE_BYTES_READ,
    payload: {
      session_id: session,
      offset: Number(query.get("offset") ?? "0"),
      length: body.length,
    },
  };
}

/** What one case gave: the three answers, the daemon requests the window host made for a read, and
 * the tags the service host reported. */
interface ReadOutcome {
  label: string;
  route: string;
  query: string;
  request?: string;
  direct: Raw;
  raw: Raw | null;
  routed: Raw;
  readsAtDaemon: string[];
  reports: TraceReport[];
}

/** A case the service host answers: its answer and the window host's equal the daemon's, the daemon
 *  was asked for no read, and the tag it reported is the daemon's, once for each of the two reads.
 */
function checkServed(world: ReadWorld, outcome: ReadOutcome): void {
  const { label, direct, raw, routed } = outcome;
  check(
    `${label}: the daemon answers 200`,
    direct.status === 200,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 120)}`,
  );
  check(
    `${label}: the service host's answer equals the daemon's: status, reason phrase, content type, cache control, length, every byte`,
    raw !== null && sameAnswer(raw, direct),
    raw === null ? "refused" : `${raw.status} ${raw.length} against ${direct.length}`,
  );
  check(
    `${label}: the window host's answer equals the daemon's and the daemon was asked for no read`,
    sameAnswer(routed, direct) && outcome.readsAtDaemon.length === 0,
    JSON.stringify(outcome.readsAtDaemon),
  );
  const want = expectedReport(
    outcome.route,
    world.session,
    direct,
    new URLSearchParams(outcome.query),
    outcome.request,
  );
  check(
    `${label}: the tag reported is the daemon's (${want?.name ?? "none"}), once for each of the two reads`,
    want !== null &&
      outcome.reports.length === 2 &&
      outcome.reports.every(
        (r) => r.name === want.name && JSON.stringify(r.payload) === JSON.stringify(want.payload),
      ),
    JSON.stringify(outcome.reports.map((r) => [r.name, r.payload])),
  );
}

/** A case the daemon answers: it refuses it with a 400 or a 404 (`refuses`) or answers 200
 *  (`delegates`); the service host does not answer, the window host's answer is the daemon's with
 *  its text and status, the daemon was asked once, and no tag was reported. */
function checkDaemons(kind: ReadCase["kind"], outcome: ReadOutcome): void {
  const { label, direct, raw, routed } = outcome;
  const said =
    kind === "refuses"
      ? direct.status === 400 || direct.status === 404
      : kind === "faults"
        ? direct.status === 500
        : direct.status === 200;
  check(
    `${label}: the daemon ${kind === "refuses" ? "refuses it with 400 or 404" : kind === "faults" ? "faults on it with 500" : "answers it with 200"}`,
    said,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 120)}`,
  );
  check(
    `${label}: the service host does not answer it, and the window host's answer is the daemon's, text and status included; the daemon was asked once and no tag was reported`,
    raw === null &&
      sameAnswer(routed, direct) &&
      outcome.readsAtDaemon.length === 1 &&
      outcome.reports.length === 0,
    `raw ${raw === null ? "refused" : "answered"}; asked ${JSON.stringify(outcome.readsAtDaemon)}; ${outcome.reports.length} tag(s)`,
  );
}

async function runReadCase(world: ReadWorld, c: ReadCase): Promise<void> {
  const began = performance.now();
  try {
    await runReadCaseTimed(world, c);
  } finally {
    noteTime(currentGroup, `case ${c.name}`, began);
  }
}

async function runReadCaseTimed(world: ReadWorld, c: ReadCase): Promise<void> {
  const target = c.target.replace(CASE_SESSION, world.session);
  const { query } = targetOf(target);
  const route = routeOf(target);
  const direct = await daemonCall(target, c.method ?? "GET", c.body);
  const reportsBefore = world.service.reports.length;
  const raw = await rawRead(
    world.link,
    route,
    world.session,
    world.fixture.ws,
    c.method === "POST" ? "" : query,
    c.body,
  );
  world.asked.length = 0;
  const routed = rawOf(
    await world.routed.request({
      path: targetOf(target).path,
      method: c.method ?? "GET",
      body: c.body,
      deadlineMs: 30_000,
    }),
  );
  const outcome: ReadOutcome = {
    label: `read, ${c.name}`,
    route,
    query,
    request: c.body,
    direct,
    raw,
    routed,
    readsAtDaemon: world.asked.filter((asked) => ROUTE_PATH.test(asked)),
    reports: world.service.reports.slice(reportsBefore),
  };
  if (c.kind === "serves") checkServed(world, outcome);
  else checkDaemons(c.kind, outcome);
  row(
    route,
    c.name,
    answerHashOf(direct),
    answerHashOf(c.kind === "serves" ? (raw ?? routed) : routed),
  );
}

/** What a read for a session or a workspace the daemon cannot serve comes to through the window
 * host: the daemon's own refusal, byte for byte. */
const READ_REFUSALS: ReadonlyArray<readonly [string, string]> = [
  ["file", "file?path=a.txt"],
  ["lines", "lines?path=a.txt"],
  ["bytes", "bytes?path=a.txt"],
];
const LISTING_REFUSALS: ReadonlyArray<readonly [string, string]> = [
  ["files", "files"],
  ["list", "files/list"],
  ["find", "files/find?q=a"],
];

async function caseReadRefusals(
  world: ReadWorld,
  real: DaemonRequests,
  hostLink: ServiceLink,
  routes: ReadonlyArray<readonly [string, string]>,
): Promise<void> {
  const base = scratchDir("fsp-read-gone-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const cases = [
    ["a session the daemon does not know", "s_nope"],
    ["a workspace that is gone", sid],
  ] as const;
  for (const [what, id] of cases) {
    for (const [route, rest] of routes) {
      const target = `/api/session/${id}/${rest}`;
      const direct = await daemonGet(target);
      world.asked.length = 0;
      const routed = rawOf(
        await routedDaemon(
          {
            request: (spec) => {
              world.asked.push(spec.path);
              return real.request(spec);
            },
            openStream: real.openStream.bind(real),
          },
          hostLink,
        ).request({ path: target, method: "GET", deadlineMs: 30_000 }),
      );
      check(
        `read, ${route} of ${what}: the daemon's 404 and its text, through the window host`,
        direct.status === 404 && sameAnswer(routed, direct),
        `${direct.status} ${direct.body.toString("utf8")}`,
      );
      row(route, `refusal: ${what}`, answerHashOf(direct), answerHashOf(routed));
    }
  }
  for (const [route, rest] of routes) {
    const raw = await rawRead(
      world.link,
      route,
      sid,
      gone,
      rest.includes("?") ? rest.slice(rest.indexOf("?") + 1) : "",
    );
    check(
      `read, ${route} of a workspace that is gone: the service host refuses a root that is not a folder`,
      raw === null,
    );
  }
}

/** The line indexes: one scan a version, shared by reads at once, eight kept, a changed file
 * scanned again. */
async function caseLineIndexes(): Promise<void> {
  const base = scratchDir("fsp-index-");
  const ws = join(base, "ws");
  mkdirSync(ws);
  for (let n = 0; n < 10; n++) writeFileSync(join(ws, `f${n}.txt`), rows(3000 + n));
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const read = (name: string, from = 0): Promise<Raw | null> =>
    rawRead(link, "lines", "s_x", ws, `path=${name}&from=${from}&count=2`);
  const scans = (): number => svc.service.lineIndexes.scans;
  await read("f0.txt");
  await read("f0.txt", 1500);
  await read("f0.txt", 2999);
  check(
    "line index: three reads of one version scan the file once",
    scans() === 1,
    `${scans()} scan(s)`,
  );
  await Promise.all([read("f1.txt"), read("f1.txt", 1200), read("f1.txt", 2000)]);
  check(
    "line index: three reads of one version at once share one scan",
    scans() === 2,
    `${scans()} scan(s)`,
  );
  writeFileSync(join(ws, "f0.txt"), rows(3000) + "more\n");
  const changed = await read("f0.txt", 2999);
  check(
    "line index: a changed file is scanned again, and the new line is read",
    scans() === 3 &&
      changed !== null &&
      (JSON.parse(changed.body.toString("utf8")) as { total: number }).total === 3002,
    `${scans()} scan(s)`,
  );
  for (let n = 2; n < 10; n++) await read(`f${n}.txt`);
  const before = scans();
  await read("f9.txt");
  check(
    "line index: the last eight versions are kept: the newest is read with no scan",
    scans() === before,
    `${scans()} scan(s) after ${before}`,
  );
  await read("f1.txt");
  check(
    "line index: a version past the eighth is scanned again",
    scans() === before + 1,
    `${scans()} scan(s) after ${before}`,
  );
  link.close();
}

/** The window host's own behaviour around the link: no link, a cancelled request, a link that
 * closes under a read. */
async function caseReadLinks(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-read-links-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const asked: string[] = [];
  const counting = {
    request: (spec: Parameters<DaemonRequests["request"]>[0]) => {
      asked.push(spec.path);
      return real.request(spec);
    },
    openStream: real.openStream.bind(real),
  };
  const target = `/api/session/${sid}/file?path=README.md`;
  const direct = await daemonGet(target);

  const unlinked = new ServiceLink();
  const waited = await routedDaemon(counting, unlinked).request({
    path: target,
    method: "GET",
    deadlineMs: 400,
  });
  check(
    "read links: with no link to the service host the read waits for one under its deadline and asks the daemon for no read",
    waited.kind === "timeout" && !asked.some((path) => path.endsWith("/file?path=README.md")),
    JSON.stringify(asked),
  );

  const controller = new AbortController();
  const stopped = routedDaemon(counting, unlinked).request({
    path: target,
    method: "GET",
    deadlineMs: 5_000,
    signal: controller.signal,
  });
  controller.abort(new Cancelled("the pane closed"));
  const stoppedResult = await stopped;
  check(
    "read links: a read its caller cancels ends as cancelled with the caller's reason",
    stoppedResult.kind === "cancelled" && stoppedResult.why === "the pane closed",
    JSON.stringify(stoppedResult),
  );

  asked.length = 0;
  const deaf = new MessageChannel();
  const hostLink = new ServiceLink();
  hostLink.attach(hostEnd(deaf.port1));
  deaf.port2.on("message", () => {
    deaf.port2.close();
  });
  const fellBack = rawOf(
    await routedDaemon(counting, hostLink).request({
      path: target,
      method: "GET",
      deadlineMs: 10_000,
    }),
  );
  check(
    "read links: a link that closes under a read sends the read to the daemon, and its answer is the daemon's",
    sameAnswer(fellBack, direct) &&
      asked.filter((path) => path.endsWith("/file?path=README.md")).length === 1,
    JSON.stringify(asked),
  );
  row("file", "a link that closes under a read", answerHashOf(direct), answerHashOf(fellBack));
  real.destroy();
}

/** One workspace's world: a session on it, the service host with a raw link and the window host's
 * routing, and the daemon requests the routing makes. */
interface Opened {
  world: ReadWorld;
  real: DaemonRequests;
  hostLink: ServiceLink;
  close: () => void;
}

async function openWorld(daemonSocket: string, fixture: Fixture): Promise<Opened> {
  const sid = await session(fixture.ws);
  const service = newService();
  const link = rawLink(service.service, 1);
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  service.service.attachHostLink(2, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  const asked: string[] = [];
  const counting = {
    request: (spec: Parameters<DaemonRequests["request"]>[0]) => {
      asked.push(spec.path);
      return real.request(spec);
    },
    openStream: real.openStream.bind(real),
  };
  const world: ReadWorld = {
    fixture,
    session: sid,
    service,
    link,
    asked,
    routed: routedDaemon(counting, hostLink),
  };
  return {
    world,
    real,
    hostLink,
    close: () => {
      link.close();
      channel.port1.close();
      real.destroy();
    },
  };
}

async function caseReads(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-reads-");
  const fixture = repoWorkspace(join(base, "one"));
  put(fixture.ws, READ_EXTRAS);
  readLinks(fixture.ws, fixture.outside);
  const { world, real, hostLink, close } = await openWorld(daemonSocket, fixture);
  for (const c of readCases()) await runReadCase(world, c);
  await timed("read refusals", () => caseReadRefusals(world, real, hostLink, READ_REFUSALS));
  close();
  await timed("read line indexes", () => caseLineIndexes());
  await timed("read links", () => caseReadLinks(daemonSocket));
}

// ── the listing group (sprint 714): /files, /files/list, /files/find
// ──────────────────────────────

/** The root `.ignore` of the listing workspace: one of each form of line the daemon reads
 * (`_ignore_rules`). */
const ROOT_IGNORE = [
  "# a comment",
  "",
  "\\#hash.txt",
  "\\!bang.txt",
  "trailing   ",
  "escaped\\ ",
  "*.py[cod]",
  "[Dd]ebug_*",
  "data_[0-9].csv",
  "[!a-c]_odd.txt",
  "**/gen/**",
  "docs/*.md",
  "!docs/readme.md",
  "a+b.txt",
  "a(b).txt",
  "{braces}.txt",
  "a|b.txt",
  "a^b$.txt",
  "q?.txt",
  "/only_root.txt",
  "rooted/dir/",
  "**/deep_ignored",
  "[oops.txt",
  "\\[esc].txt",
  "multi/**/leaf.txt",
].join("\n");

/** Files of the listing workspace, beside `repoWorkspace`'s: what the rules above and each folder's
 *  own ignore file take, the names the walk always skips, names that sort and match by Python's
 *  `lower`, names with a line break, and a folder with 600 files. */
const LISTING_FILES: Record<string, string | Buffer> = {
  ".ignore": ROOT_IGNORE,
  "#hash.txt": "x",
  "!bang.txt": "x",
  trailing: "x",
  "escaped ": "x",
  "a.py": "x",
  "a.pyc": "x",
  "a.pyo": "x",
  "a.pyd": "x",
  Debug_x: "x",
  debug_y: "x",
  Xdebug_z: "x",
  "data_5.csv": "x",
  "data_a.csv": "x",
  "c_odd.txt": "x",
  "d_odd.txt": "x",
  "b_odd.txt": "x",
  "docs/readme.md": "x",
  "docs/other.md": "x",
  "docs/sub/inner.md": "x",
  "gen/x.txt": "x",
  "src/gen/y.txt": "x",
  "a/gen/b/c.txt": "x",
  "gen.txt": "x",
  "a+b.txt": "x",
  "aab.txt": "x",
  "a(b).txt": "x",
  "ab.txt": "x",
  "{braces}.txt": "x",
  "a|b.txt": "x",
  "a^b$.txt": "x",
  "qz.txt": "x",
  "q.txt": "x",
  "qzz.txt": "x",
  "only_root.txt": "x",
  "sub/only_root.txt": "x",
  "rooted/dir/x.txt": "x",
  "rooted/x.txt": "x",
  "other/rooted/dir/x.txt": "x",
  deep_ignored: "x",
  "x/deep_ignored/z.txt": "x",
  "[oops.txt": "x",
  "[esc].txt": "x",
  "multi/a/b/leaf.txt": "x",
  "multi/leaf.txt": "x",
  "multi/keep.txt": "x",
  "docs.txt": "x",
  "docs-notes.txt": "x",
  "src.txt": "x",
  "sub.txt": "x",
  "multi.txt": "x",
  "sub/.gitignore": "*.tmp\n!keep.tmp\n/only_here.txt\ndeep/\nsub_only/**\n",
  "sub/a.tmp": "x",
  "sub/keep.tmp": "x",
  "sub/only_here.txt": "x",
  "sub/x/only_here.txt": "x",
  "sub/x/a.tmp": "x",
  "sub/x/keep.tmp": "x",
  "sub/deep/inner.txt": "x",
  "sub/keep.txt": "x",
  "sub/sub_only/z.txt": "x",
  "sub/sub_only/a/b.txt": "x",
  "crlf/.gitignore": "skip.txt\r\n*.bak\r\n",
  "crlf/skip.txt": "x",
  "crlf/x.bak": "x",
  "crlf/keep.txt": "x",
  "uni/.gitignore":
    "wide\u3000\nnbsp\u00a0\na\u2028b.txt\n\u001cfs.txt\nu\u0308n\u0308i_skip.txt\n\u00fcn\u00ef_skip.txt\nusep\u001f\nfeff\ufeff\n",
  "uni/usep": "x",
  "uni/feff": "x",
  "uni/feff\ufeff": "x",
  "uni/wide": "x",
  "uni/nbsp": "x",
  "uni/a": "x",
  "uni/b.txt": "x",
  "uni/fs.txt": "x",
  "uni/\u00fcn\u00ef_skip.txt": "x",
  "uni/other.txt": "x",
  "vt/.gitignore": "vt1.txt\u000bvt2.txt\u000cvt3.txt\n",
  "vt/vt1.txt": "x",
  "vt/vt2.txt": "x",
  "vt/vt3.txt": "x",
  "vt/vt4.txt": "x",
  "bom/.gitignore": Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from("bomfirst.txt\nbomsecond.txt\n"),
  ]),
  "bom/bomfirst.txt": "x",
  "bom/bomsecond.txt": "x",
  "bom/keep.txt": "x",
  "empty_rules/.gitignore": "",
  "empty_rules/.ignore": "  \n\t\n",
  "empty_rules/x.txt": "x",
  ".DS_Store": "x",
  "Thumbs.db": "x",
  ".svn/x": "x",
  ".hg/x": "x",
  ".jj/x": "x",
  "bower_components/x.js": "x",
  "sub/node_modules/z.js": "x",
  "sub/.DS_Store": "x",
  ".substrate-write-x": "x",
  ".substrate-write-dir/inside.txt": "x",
  "d\u00e9j\u00e0/x.txt": "x",
  "dir with spaces/x.txt": "x",
  "\u65e5\u672c/x.txt": "x",
  "\u{1f600}/y.txt": "x",
  "nl/a\nb.txt": "x",
  "nl/a\rb.txt": "x",
  "nl/a\u2028b.txt": "x",
  "nl/ab.txt": "x",
  "sort/b.txt": "x",
  "sort/Bz.txt": "x",
  "sort/a.txt": "x",
  "sort/Ab.txt": "x",
  "sort/_u.txt": "x",
  "sort/Zed.txt": "x",
  "sort/zeta.txt": "x",
  "sort/ZETA2.txt": "x",
  "sort/alpha/x": "x",
  "sort/Beta/x": "x",
  "sort/\u00dcn\u00ef.txt": "x",
  "sort/\u00e9tude.txt": "x",
  "sort/\u00c9tude2.txt": "x",
  "sort/\u00df1.txt": "x",
  "sort/\u1e9e2.txt": "x",
  "sort/\u01301.txt": "x",
  "sort/i1.txt": "x",
  "sort/I2.txt": "x",
  "sort/\u03c31.txt": "x",
  "sort/\u03c22.txt": "x",
  "sort/\u03a33.txt": "x",
  "sort/\u{1f600}.txt": "x",
  "sort/\u65e5\u672c.txt": "x",
  "sort/\uff46.txt": "x",
  "sort/\ufb01.txt": "x",
  "sort/\ue000.txt": "x",
  "sort/\uffee.txt": "x",
  "isdir/.gitignore/x": "x",
  "isdir/keep.txt": "x",
  "times/zero.txt": "x",
  "times/one.txt": "x",
  "times/whole.txt": "x",
  "times/frac.txt": "x",
  "times/frac2.txt": "x",
  "empty/.keep": "x",
};

/** The listing workspace: `repoWorkspace`'s tree and the files above, a folder of 600, links of
 *  each kind, a pipe, files with set modified times and a folder the server cannot read (restored
 *  by `unlockListing`). */
function listingWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  const { ws } = fixture;
  put(ws, LISTING_FILES);
  for (let n = 0; n < 600; n++) put(ws, { [`big/file-${String(n).padStart(3, "0")}.txt`]: "x" });
  symlinkSync("src", join(ws, "link_dir"));
  symlinkSync("README.md", join(ws, "link_file"));
  symlinkSync(join(ws, "README.md"), join(ws, "link_abs"));
  symlinkSync("nowhere", join(ws, "link_broken"));
  symlinkSync("../README.md", join(ws, "sub", "link_up"));
  spawnSync("mkfifo", [join(ws, "fifo_pipe")], { stdio: "ignore" });
  for (const [name, seconds] of [
    ["zero", 0],
    ["one", 1],
    ["whole", 1_700_000_000],
    ["frac", 1_700_000_000.123456],
    ["frac2", 1_700_000_000.1],
  ] as const)
    fs.utimesSync(join(ws, "times", `${name}.txt`), seconds, seconds);
  mkdirSync(join(ws, "locked"));
  writeFileSync(join(ws, "locked", "x"), "x");
  fs.chmodSync(join(ws, "locked"), 0);
  return fixture;
}

const unlockListing = (fixture: Fixture): void => {
  fs.chmodSync(join(fixture.ws, "locked"), 0o700);
};

function listingCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  return [
    ...folderCases(make("files")),
    ...listAllCases(make("files/list")),
    ...findCases(make("files/find")),
  ];
}

function folderCases(f: Make): ReadCase[] {
  const served = [
    "",
    "?dir=",
    "?dir=.",
    "?dir=src",
    "?dir=src/",
    "?dir=src/deep/",
    "?dir=src/deep/nested",
    "?dir=./src",
    "?dir=src/../src",
    "?dir=src//deep",
    "?dir=link_dir",
    "?dir=link_dir/deep",
    "?dir=sort",
    "?dir=big",
    "?dir=times",
    "?dir=nl",
    "?dir=empty",
    "?dir=dir%20with%20spaces",
    "?dir=dir+with+spaces",
    "?dir=d%C3%A9j%C3%A0",
    "?dir=%E6%97%A5%E6%9C%AC",
    "?dir=%73rc",
    "?dir=sub",
    "?dir=docs",
    "?dir=crlf",
    "?dir=uni",
    "?dir=bom",
    "?dir=isdir",
    "?dir=src&dir=sub",
    "?dir=&dir=src",
    "?DIR=src",
    "?dir=src&x=1",
    "?dir=multi/a",
    "?dir=.substrate-write-dir",
    "?dir=.git",
  ];
  const refused = [
    "?dir=..",
    "?dir=/etc",
    "?dir=a%00b",
    "?dir=link_out",
    "?dir=README.md",
    "?dir=nope",
    "?dir=link_file",
    "?dir=link_broken",
    "?dir=link_abs",
    "?dir=../outside",
    "?dir=src/../..",
    "?dir=link_dir/../..",
    "?dir=%2e%2e",
    "?dir=fifo_pipe",
    "?dir=nope/deeper",
  ];
  return [
    ...served.map((query) => f(query)),
    ...refused.map((query) => f(query, query, "refuses")),
    f("?dir=locked", "?dir=locked", "faults"),
  ];
}

function listAllCases(l: Make): ReadCase[] {
  return [l("", "the whole workspace"), l("?x=1", "a query it ignores")];
}

function findCases(q: Make): ReadCase[] {
  const served = [
    "?q=util",
    "?q=DEEP",
    "?q=ap&fuzzy=1",
    "?q=n",
    "?q=needle",
    "?q=debug",
    "",
    "?q=",
    "?q=%20",
    "?q=a.b",
    "?q=a%2Bb",
    "?q=a+b",
    "?q=%28",
    "?q=%5B",
    "?q=%5C",
    "?q=*",
    "?q=txt&fuzzy=1",
    "?q=txt&fuzzy=true",
    "?q=a&fuzzy=1&fuzzy=0",
    "?q=a&fuzzy=&fuzzy=1",
    "?q=a&fuzzy=0",
    "?q=%CF%83",
    "?q=%CF%82",
    "?q=%C4%B0",
    "?q=i",
    "?q=%C3%9F",
    "?q=%E1%BA%9E",
    "?q=ab&fuzzy=1",
    "?q=ab",
    "?q=%F0%9F%98%80",
    "?q=%F0%9F%98%80%F0%9F%98%80&fuzzy=1",
    "?q=file-",
    "?q=file-&fuzzy=1",
    "?q=f-1&fuzzy=1",
    "?q=big",
    "?q=sort",
    "?q=.",
    "?q=%2F",
    "?q=%7B",
    "?q=%24",
    "?q=%5E",
    "?q=%7C",
    "?q=%E2%80%A8",
    "?q=gen",
    "?q=only",
    "?q=keep",
    "?q=x&fuzzy=1",
    "?q=ZED",
    "?q=zeta",
    "?q=%C3%9Cn",
    "?q=%C3%BCn",
    "?q=%EF%BD%86",
    "?q=%EF%AC%81",
    "?q=nope",
  ];
  return served.map((query) => q(query));
}

/** One workspace's cases, the three answerers and the checks of the read group. */
async function listingWorld(
  daemonSocket: string,
  fixture: Fixture,
  cases: ReadCase[],
  refusals = false,
): Promise<void> {
  const opened = await openWorld(daemonSocket, fixture);
  for (const c of cases) await runReadCase(opened.world, c);
  if (refusals)
    await caseReadRefusals(opened.world, opened.real, opened.hostLink, LISTING_REFUSALS);
  opened.close();
}

/** What the host does not read as Python does: each form is the daemon's, and only the folders and
 * the walks it touches. */
function oddCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  const files = make("files");
  const list = make("files/list");
  const find = make("files/find");
  return [
    files("?dir=oddrules"),
    files("?dir=badutf"),
    list(
      "",
      "an ignore class outside the subset and an ignore file that is not UTF-8",
      "delegates",
    ),
    find("?q=x", "?q=x", "delegates"),
    find("", "no query: nothing walked"),
    files("?dir=epoch", "?dir=epoch (a modified time next to the epoch)", "delegates"),
    files("?dir=zero"),
    files("?dir=exotic", "?dir=exotic (U+A7CE)", "delegates"),
    files("?dir=fffd", "?dir=fffd (U+FFFD)", "delegates"),
  ];
}

function oddWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  put(fixture.ws, {
    "oddrules/.gitignore": "[a-c-e]x.txt\n[z-a]y.txt\n",
    "oddrules/bx.txt": "x",
    "oddrules/ex.txt": "x",
    "oddrules/-x.txt": "x",
    "oddrules/y.txt": "x",
    "badutf/.gitignore": Buffer.from([0x61, 0xff, 0x0a]),
    "badutf/a.txt": "x",
    "epoch/tiny.txt": "x",
    "zero/zero.txt": "x",
    "exotic/\ua7ce.txt": "x",
    "exotic/plain.txt": "x",
    "fffd/bad\ufffdname.txt": "x",
  });
  fs.utimesSync(join(fixture.ws, "epoch", "tiny.txt"), 0.0001, 0.0001);
  fs.utimesSync(join(fixture.ws, "zero", "zero.txt"), 0, 0);
  return fixture;
}

/** Names the walk lists whatever Python's `lower` does with them (U+A7CE: only `find` and a folder
 * listing lower a name), and names it cannot (U+FFFD). */
function lowerCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  return [
    make("files/list")("", "a name holding U+A7CE"),
    make("files/find")("?q=plain", "?q=plain beside a name holding U+A7CE", "delegates"),
    make("files/find")("", "no query"),
  ];
}

/** The 50,000-file cut and the 512-file cut of the find. */
function capCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  const list = make("files/list");
  const find = make("files/find");
  return [
    list("", "50,000 files and truncated"),
    find("?q=xx", "?q=xx (512 matches: not truncated)"),
    find("?q=yy", "?q=yy (513 matches: truncated)"),
    find("?q=f0000", "?q=f0000 inside the cut"),
    find("?q=f4", "?q=f4 (past the cut)"),
    make("files")("?dir=many", "?dir=many (50,001 entries)"),
  ];
}

function capWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const outside = join(base, "outside");
  mkdirSync(join(ws, "f512"), { recursive: true });
  mkdirSync(join(ws, "f513"));
  mkdirSync(join(ws, "many"));
  mkdirSync(outside);
  writeFileSync(join(ws, "a.txt"), "x");
  for (let n = 1; n <= 512; n++)
    writeFileSync(join(ws, "f512", `xx${String(n).padStart(3, "0")}.txt`), "");
  for (let n = 1; n <= 513; n++)
    writeFileSync(join(ws, "f513", `yy${String(n).padStart(3, "0")}.txt`), "");
  for (let n = 0; n <= 50_000; n++)
    writeFileSync(join(ws, "many", `f${String(n).padStart(5, "0")}`), "");
  return { ws, outside };
}

async function caseListings(daemonSocket: string): Promise<void> {
  const main = await timed("listing workspace built", () =>
    listingWorkspace(join(scratchDir("fsp-listing-"), "one")),
  );
  try {
    await listingWorld(daemonSocket, main, listingCases(), true);
  } finally {
    unlockListing(main);
  }
  await listingWorld(
    daemonSocket,
    oddWorkspace(join(scratchDir("fsp-listing-odd-"), "one")),
    oddCases(),
  );
  const exotic = join(scratchDir("fsp-listing-exotic-"), "ws");
  put(exotic, { "\ua7ce.txt": "x", "plain.txt": "x" });
  await listingWorld(daemonSocket, { ws: exotic, outside: exotic }, lowerCases());
  const cap = await timed("listing cap workspace built (50,000 files)", () =>
    capWorkspace(scratchDir("fsp-listing-cap-")),
  );
  await listingWorld(daemonSocket, cap, capCases());
}

// ── the diff group (sprint 715): /diff
// ────────────────────────────────────────────────────────────

const GIT_IDENTITY = [
  "-c",
  "user.email=fixture@example.invalid",
  "-c",
  "user.name=fixture",
  "-c",
  "commit.gpgsign=false",
];

/** `git -C cwd ...` for building a fixture: the run must succeed. */
function git(cwd: string, ...args: string[]): void {
  const done = spawnSync("git", ["-C", cwd, ...GIT_IDENTITY, ...args], { encoding: "utf8" });
  if (done.status !== 0) throw new Error(`git ${args.join(" ")} in ${cwd}: ${done.stderr}`);
}
const commitAll = (cwd: string): void => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", "base");
};

/** A repository at `ws` holding `files`, committed, and then `changes` written over it. */
function repository(
  ws: string,
  files: Record<string, string | Buffer>,
  changes: Record<string, string | Buffer> = {},
): void {
  mkdirSync(ws, { recursive: true });
  git(ws, "init", "-q", "-b", "main");
  put(ws, files);
  commitAll(ws);
  put(ws, changes);
}

const LATIN = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]);
const PIC = Buffer.concat([
  Buffer.from([0, 1, 2, 255]),
  Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
]);
const numbered = (marks: Record<number, string> = {}): string =>
  Array.from({ length: 2500 }, (_, i) => `${marks[i + 1] ?? `line ${i + 1}`}\n`).join("");

/** What the diff repository commits. */
const DIFF_COMMITTED: Record<string, string | Buffer> = {
  ".gitignore": "*.log\nbuild/\n",
  "README.md": "# Fixture\nfind the needle here\n",
  "src/app.py": "def main():\n    return 1\n",
  "src/keep.py": "unchanged\n",
  "latin.txt": LATIN,
  "latin_gone.txt": LATIN,
  "utf16.txt": utf16("hi\n", false),
  "bom.txt": Buffer.concat([BOM, Buffer.from("one\ntwo\n")]),
  "bom_first.txt": Buffer.concat([BOM, Buffer.from("one\ntwo\n")]),
  "crlf.txt": "a\r\nb\r\nc\r\n",
  "crlf_latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0x78, 0x0d, 0x0a]),
  "crlf16.txt": utf16("hi\r\nx\r\n", false),
  "data/pic.bin": PIC,
  "data/gone.bin": PIC,
  "old_name.txt": "rename me\nsecond line\nthird line\n",
  "staged_old.txt": "stage a rename\nsecond line\nthird line\n",
  "é.txt": "é\n",
  "a b.txt": "space\n",
  'quo"te.txt': "q\n",
  "tab\tname.txt": "t\n",
  "big_lines.txt": numbered(),
  "line_seps.txt": "a\n",
  "cr.txt": "x\n",
  "ctl.txt": "p\n",
  "dash.txt": "-- a\nkeep\n++ b\n",
  "mode.sh": "#!/bin/sh\n",
  "empty.txt": "",
  "nonl.txt": "a",
};

/** What changes after the commit: the shapes `workspace_diff` and `workspace_hunks` tell apart. */
function diffChanges({ ws, outside }: Fixture): void {
  put(ws, {
    "src/app.py": "def main():\n    return 2\n",
    "latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x21, 0x0a]),
    "utf16.txt": utf16("hi\nthere\n", false),
    "bom.txt": Buffer.concat([BOM, Buffer.from("one\nTWO\n")]),
    "bom_first.txt": Buffer.concat([BOM, Buffer.from("ONE\ntwo\n")]),
    "crlf.txt": "a\r\nB\r\nc\r\n",
    "crlf_latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0x79, 0x0d, 0x0a]),
    "crlf16.txt": utf16("hi\r\ny\r\n", false),
    "data/pic.bin": Buffer.concat([PIC, Buffer.from([7])]),
    "é.txt": "é!\n",
    "a b.txt": "space!\n",
    'quo"te.txt': "q!\n",
    "tab\tname.txt": "t!\n",
    "big_lines.txt": numbered({ 1: "first", 1500: "middle", 2500: "last" }),
    "line_seps.txt": "a b\n",
    "cr.txt": "x\ry\n",
    "ctl.txt": "p\v\f\x1c\x1d\x1e\u0085q\n",
    "dash.txt": "-- A\nkeep\n++ B\n",
    "empty.txt": "x\n",
    "nonl.txt": "b",
    "fresh.txt": "new\n",
    "fresh_dir/deep/x.txt": "x\n",
    "日本.txt": "j\n",
    "fresh_latin.txt": LATIN,
    "fresh.bin": Buffer.from([0, 1, 2]),
    "fresh_utf16.txt": utf16("w\n", false),
    "fresh_bom.txt": Buffer.concat([BOM, Buffer.from("b\n")]),
    "debug.log": "ignored\n",
    "build/out.js": "ignored\n",
    "ignored_latin.log": LATIN,
    "staged_new_file.txt": "one\n",
  });
  for (const gone of ["README.md", "latin_gone.txt", "data/gone.bin"]) unlinkSync(join(ws, gone));
  renameSync(join(ws, "old_name.txt"), join(ws, "new_name.txt"));
  git(ws, "mv", "staged_old.txt", "staged_new.txt");
  fs.chmodSync(join(ws, "mode.sh"), 0o755);
  git(ws, "add", "staged_new_file.txt");
  writeFileSync(join(ws, "staged_new_file.txt"), "one\ntwo\n");
  symlinkSync("src/app.py", join(ws, "link_file"));
  symlinkSync(outside, join(ws, "link_out"));
}

function diffRepoWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const outside = join(base, "outside");
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, "secret.txt"), "outside the workspace\n");
  repository(ws, DIFF_COMMITTED);
  const fixture = { ws, outside };
  diffChanges(fixture);
  return fixture;
}

const DIFF_SESSION = `/api/session/${CASE_SESSION}/diff`;
const diffCase = (query: string, name = query, kind: ReadCase["kind"] = "serves"): ReadCase => ({
  name: `diff ${name}`,
  target: `${DIFF_SESSION}${query}`,
  kind,
});
const pathQuery = (rel: string): string =>
  `?path=${encodeURIComponent(rel).replaceAll("%2F", "/")}`;
const pathCases = (rels: readonly string[]): ReadCase[] =>
  rels.map((rel) => diffCase(pathQuery(rel), rel));

const DIFF_PATHS = [
  "src/app.py",
  "README.md",
  "src/keep.py",
  "latin.txt",
  "utf16.txt",
  "bom.txt",
  "bom_first.txt",
  "crlf.txt",
  "crlf_latin.txt",
  "crlf16.txt",
  "data/pic.bin",
  "data/gone.bin",
  "old_name.txt",
  "new_name.txt",
  "staged_old.txt",
  "staged_new.txt",
  "é.txt",
  "a b.txt",
  'quo"te.txt',
  "tab\tname.txt",
  "big_lines.txt",
  "line_seps.txt",
  "cr.txt",
  "ctl.txt",
  "dash.txt",
  "mode.sh",
  "empty.txt",
  "nonl.txt",
  "fresh.txt",
  "fresh_dir/deep/x.txt",
  "fresh_dir",
  "日本.txt",
  "fresh_latin.txt",
  "fresh.bin",
  "fresh_utf16.txt",
  "fresh_bom.txt",
  "debug.log",
  "build/out.js",
  "ignored_latin.log",
  "staged_new_file.txt",
  "link_file",
  "link_file/..",
  "nope.txt",
  "src",
  "src/",
  "data",
  "./src/app.py",
  "src//app.py",
  "src/../README.md",
  "src/./app.py",
  "README.md/",
];

/** The repository's cases: the whole read, every path above, the query forms, and what the daemon
 * refuses or faults on. */
function repoDiffCases(): ReadCase[] {
  const refused = [
    "..",
    "../outside",
    "/etc/passwd",
    "a%00b",
    "link_out/secret.txt",
    "link_out",
    "src/../..",
  ];
  return [
    diffCase("", "the whole workspace"),
    ...pathCases(DIFF_PATHS),
    diffCase("?path=%C3%A9.txt", "?path=%C3%A9.txt (percent-encoded)"),
    diffCase("?path=a+b.txt", "?path=a+b.txt (a plus is a space)"),
    diffCase("?path=src/app.py&path=README.md", "the first path wins"),
    diffCase("?path=", "a blank path reads the whole workspace"),
    diffCase("?PATH=src/app.py", "a name in capitals reads the whole workspace"),
    diffCase("?x=1", "a query it ignores"),
    diffCase("?path=src/app.py&x=1", "a path and another name"),
    ...refused.map((rel) =>
      diffCase(rel.includes("%") ? `?path=${rel}` : pathQuery(rel), rel, "refuses"),
    ),
    diffCase("?path=latin_gone.txt", "a deleted file whose base is not UTF-8", "faults"),
    diffCase("?path=.", "the workspace itself, whose diff holds that file's", "faults"),
  ];
}

/** A repository with no commit, a folder outside every repository, and a folder that holds a `.git`
 * that is not a repository. */
function shapesWorkspaces(base: string): Record<"uncommitted" | "plain" | "broken", Fixture> {
  const uncommitted = join(base, "uncommitted");
  mkdirSync(uncommitted, { recursive: true });
  git(uncommitted, "init", "-q", "-b", "main");
  put(uncommitted, { "a.txt": "a\n", "sub/b.txt": "b\n" });
  const plain = join(base, "plain");
  put(plain, { "a.txt": "a\n", "sub/b.txt": "b\n" });
  const broken = join(base, "broken");
  put(broken, { "a.txt": "a\n" });
  mkdirSync(join(broken, ".git"), { recursive: true });
  mkdirSync(join(broken, "inner", ".git"), { recursive: true });
  put(broken, { "inner/c.txt": "c\n" });
  return {
    uncommitted: { ws: uncommitted, outside: base },
    plain: { ws: plain, outside: base },
    broken: { ws: broken, outside: base },
  };
}

function shapeCases(): ReadCase[] {
  return [
    diffCase("", "the whole workspace"),
    diffCase("?path=a.txt"),
    diffCase("?path=sub/b.txt"),
    diffCase("?path=inner/c.txt"),
    diffCase("?path=nope.txt"),
    diffCase("?path=..", "..", "refuses"),
  ];
}

/** A folder holding repositories: at each depth the scan reaches and not past it, in places it does
 * not enter, one inside another, and a `.git` that is not one. */
function repositoriesWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  put(ws, { "loose.txt": "loose\n" });
  repository(
    join(ws, "proj"),
    { "x.py": "one\ntwo\n", "keep.py": "k\n" },
    { "x.py": "one\nTWO\n", "y.py": "new\n" },
  );
  repository(join(ws, "other", "inner"), { "z.py": "z1\n" }, { "z.py": "z2\n" });
  repository(join(ws, "d1", "d2", "d3", "repo4"), { "f.txt": "f\n" }, { "f.txt": "F\n" });
  repository(join(ws, "d1", "d2", "d3", "x", "repo5"), { "g.txt": "g\n" }, { "g.txt": "G\n" });
  for (const skipped of ["node_modules/r", ".hidden/r", "dist/r"])
    repository(join(ws, skipped), { "s.txt": "s\n" }, { "s.txt": "S\n" });
  repository(join(ws, "café", "p"), { "u.txt": "u\n" }, { "u.txt": "U\n" });
  // The scan's order is the walk's, not the paths' own: `a/z` is met before `a-b`, and `a-b` sorts
  // before `a/z`.
  repository(join(ws, "a", "z"), { "q.txt": "q\n" }, { "q.txt": "Q\n" });
  repository(join(ws, "a-b"), { "r.txt": "r\n" }, { "r.txt": "R\n" });
  repository(join(ws, "proj", "vendor", "lib"), { "v.py": "v\n" }, { "v.py": "V\n" });
  mkdirSync(join(ws, "bogus", ".git"), { recursive: true });
  put(ws, { "bogus/x.txt": "x\n" });
  symlinkSync(join(ws, "proj"), join(ws, "link_proj"));
  return { ws, outside: base };
}

function repositoriesCases(): ReadCase[] {
  return [
    diffCase("", "the whole workspace"),
    ...pathCases([
      "proj/x.py",
      "proj/y.py",
      "proj/keep.py",
      "proj",
      "proj/",
      "other/inner/z.py",
      "d1/d2/d3/repo4/f.txt",
      "d1/d2/d3/x/repo5/g.txt",
      "node_modules/r/s.txt",
      ".hidden/r/s.txt",
      "dist/r/s.txt",
      "proj/vendor/lib/v.py",
      "bogus/x.txt",
      "loose.txt",
      "café/p/u.txt",
      "link_proj/x.py",
      "nope/x.py",
      "proj/../proj/x.py",
      "a/z/q.txt",
      "a-b/r.txt",
    ]),
    diffCase("?path=..", "..", "refuses"),
    diffCase(
      pathQuery("proj/../loose.txt"),
      "proj/../loose.txt (outside its repository)",
      "refuses",
    ),
  ];
}

/** A repository that holds another (untracked, so the outer repository adds it as a link to a
 * commit), and a workspace inside a repository. */
function innerWorkspaces(base: string): { outer: Fixture; sub: Fixture; linked: Fixture } {
  const outer = join(base, "outer");
  repository(
    outer,
    { "a.txt": "a\n", "pkg/a.py": "a1\n", "other/b.py": "b1\n", "top.txt": "t1\n" },
    { "pkg/a.py": "a2\n", "other/b.py": "b2\n", "top.txt": "t2\n", "pkg/new.py": "n\n" },
  );
  repository(join(outer, "vendor", "lib"), { "v.py": "v\n" }, { "v.py": "V\n" });
  const link = join(base, "link");
  symlinkSync(outer, link);
  return {
    outer: { ws: outer, outside: base },
    sub: { ws: join(outer, "pkg"), outside: base },
    linked: { ws: link, outside: base },
  };
}

const OUTER_PATHS = [
  ".",
  "a.txt",
  "top.txt",
  "pkg/a.py",
  "pkg/new.py",
  "vendor/lib/v.py",
  "vendor/lib",
  "vendor",
  "other/b.py",
];
const SUB_PATHS = ["a.py", "new.py", "../top.txt", "../other/b.py", "nope.py", "."];

/** A repository whose paths git does not quote (`core.quotepath` false): non-ASCII names come out
 * raw, and Python splits a line at U+2028 and U+0085. */
function quotepathWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const names = ["é.txt", "a b.txt", "n\u0085l.txt", "plain.txt", "tab\tname.txt"];
  mkdirSync(ws, { recursive: true });
  git(ws, "init", "-q", "-b", "main");
  git(ws, "config", "core.quotepath", "false");
  for (const name of names) put(ws, { [name]: "1\n" });
  commitAll(ws);
  for (const name of names) put(ws, { [name]: "2\n" });
  return { ws, outside: base };
}

/** A file rewritten, to the same size and the same modified time, after the commit: git sees it
 *  only by the racy-time rule against the index's own time, which the scratch copy of the index
 *  must keep. The harness makes it until the commit and the file share a second. */
function racyWorkspace(base: string): Fixture {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const ws = join(base, `try${attempt}`);
    const ref = join(base, `ref${attempt}`);
    mkdirSync(ws, { recursive: true });
    git(ws, "init", "-q", "-b", "main");
    writeFileSync(join(ws, "r.txt"), "aaaa\n");
    git(ws, "add", "-A");
    spawnSync("cp", ["-p", join(ws, "r.txt"), ref]);
    git(ws, "commit", "-q", "-m", "base");
    writeFileSync(join(ws, "r.txt"), "bbbb\n");
    spawnSync("touch", ["-r", ref, join(ws, "r.txt")]);
    const sameSecond =
      Math.floor(fs.statSync(join(ws, ".git", "index")).mtimeMs / 1000) ===
      Math.floor(fs.statSync(join(ws, "r.txt")).mtimeMs / 1000);
    if (sameSecond) return { ws, outside: base };
  }
  throw new Error("the harness could not make a file and an index share a second");
}

/** A repository of 2,000 untracked files and 200 changed ones. */
function bulkWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const committed: Record<string, string> = {};
  for (let n = 0; n < 300; n += 1) committed[`bulk/f${String(n).padStart(4, "0")}.txt`] = `${n}\n`;
  const changed: Record<string, string> = {};
  for (let n = 0; n < 200; n += 1)
    changed[`bulk/f${String(n).padStart(4, "0")}.txt`] = `${n} changed\n`;
  for (let n = 0; n < 2000; n += 1) changed[`fresh/g${String(n).padStart(4, "0")}.txt`] = "new\n";
  repository(ws, committed, changed);
  return { ws, outside: base };
}

async function diffWorld(
  daemonSocket: string,
  fixture: Fixture,
  cases: ReadCase[],
  refusals = false,
): Promise<void> {
  const opened = await openWorld(daemonSocket, fixture);
  for (const c of cases) await runReadCase(opened.world, c);
  if (refusals)
    await caseReadRefusals(opened.world, opened.real, opened.hostLink, [
      ["diff", "diff"],
      ["diff", "diff?path=a.txt"],
    ]);
  opened.close();
}

const PYTHON_DIFF = [
  "import json, subprocess, sys",
  "from pathlib import Path",
  "from daemon.workspace import git",
  "real = subprocess.run",
  "timeout = float(sys.argv[3])",
  "if timeout > 0: git.subprocess.run = lambda *a, **k: real(*a, **{**k, 'timeout': timeout})",
  "root, rel = Path(sys.argv[1]), sys.argv[2]",
  "print(json.dumps(git.workspace_hunks(root, rel) if rel else git.workspace_diff(root)))",
].join("\n");

/** The daemon's own `workspace_diff` or `workspace_hunks`, run in Python under `env`, as JSON text.
 */
function daemonFunction(root: string, rel: string, env: NodeJS.ProcessEnv, timeout = 0): string {
  const done = spawnSync(
    "uv",
    ["run", "--project", "../substrate", "python", "-c", PYTHON_DIFF, root, rel, String(timeout)],
    { cwd: join(__dirname, ".."), env, encoding: "utf8" },
  );
  if (done.status !== 0)
    throw new Error(`the daemon's function failed: ${done.stderr.slice(-400)}`);
  return JSON.stringify(JSON.parse(done.stdout.trim().split("\n").pop() ?? ""));
}

/** The service host's `readDiff` under a PATH, for a folder and a path; its body as normalised
 * JSON. */
async function hostFunction(
  root: string,
  rel: string,
  path: string,
  deadlineMs?: number,
): Promise<{ text: string; report: string }> {
  const before = process.env.PATH;
  process.env.PATH = path;
  try {
    const done = await readDiff(
      await fs.promises.realpath(root),
      rel,
      "s_x",
      new AbortController().signal,
      deadlineMs,
    );
    return {
      text: done === null ? "null" : JSON.stringify(JSON.parse(done.body)),
      report: JSON.stringify(done?.report ?? null),
    };
  } finally {
    process.env.PATH = before;
  }
}

const pidAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** The places a git failure case needs: a PATH with no git (and uv, which runs the daemon's
 * Python), and a PATH whose git is a script that records its pid and sleeps. */
interface FailureWorld {
  fixture: Fixture;
  empty: string;
  uvPath: string;
  slow: string;
  pidFile: string;
}

function failureWorld(): FailureWorld {
  const base = scratchDir("fsp-git-fail-");
  const fixture = diffRepoWorkspace(join(base, "repo"));
  const [empty, uvPath, slow] = [
    join(base, "empty-path"),
    join(base, "uv-path"),
    join(base, "slow-path"),
  ];
  for (const dir of [empty, uvPath, slow]) mkdirSync(dir);
  symlinkSync(
    spawnSync("sh", ["-c", "command -v uv"], { encoding: "utf8" }).stdout.trim(),
    join(uvPath, "uv"),
  );
  const pidFile = join(base, "git.pid");
  writeFileSync(join(slow, "git"), `#!/bin/sh\necho $$ >> '${pidFile}'\nexec sleep 30\n`, {
    mode: 0o755,
  });
  return { fixture, empty, uvPath, slow, pidFile };
}

const pythonEnv = (path: string): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: path,
  VIRTUAL_ENV: "",
});
const pidsOf = (file: string): number[] =>
  fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map(Number);

/** git missing and git past its deadline: the daemon's answer is its own Python run under the same
 * PATH, or with its 30 s deadline shortened to the host's. */
async function caseGitMissingAndSlow(world: FailureWorld): Promise<void> {
  const { fixture, empty, uvPath, slow } = world;
  const slowPath = `${slow}:${process.env.PATH ?? ""}`;
  for (const rel of ["", "src/app.py"]) {
    const label = rel === "" ? "the whole workspace" : rel;
    const gone = await hostFunction(fixture.ws, rel, empty);
    const goneWant = daemonFunction(fixture.ws, rel, pythonEnv(`${uvPath}:${empty}`));
    check(
      `diff, git missing, ${label}: the answer is the daemon's, a base of none with nothing changed (its Python run with no git on PATH)`,
      gone.text === goneWant && gone.text.includes('"base":"none"'),
      gone.text.slice(0, 160),
    );
    row("diff", `git missing: ${label}`, hash(goneWant), hash(gone.text));
    const began = Date.now();
    const late = await hostFunction(fixture.ws, rel, slowPath, 300);
    const lateWant = daemonFunction(fixture.ws, rel, pythonEnv(slowPath), 0.3);
    check(
      `diff, git past its deadline, ${label}: the answer is the daemon's with its deadline shortened to 300 ms, and the host gave up within 5 s`,
      late.text === lateWant && Date.now() - began < 5_000 + 20_000,
      late.text.slice(0, 120),
    );
    row("diff", `git past its deadline: ${label}`, hash(lateWant), hash(late.text));
  }
  await sleep(200);
  const started = pidsOf(world.pidFile);
  check(
    "diff, git past its deadline: every git it started was killed",
    started.length > 0 && started.every((pid) => !pidAlive(pid)),
    JSON.stringify(started.map((pid) => [pid, pidAlive(pid)])),
  );
}

/** A cancelled read: the window host's `{ op: "cancel" }` kills the git the read started, and
 * nothing is answered or reported. */
async function caseGitCancel(world: FailureWorld): Promise<void> {
  fs.rmSync(world.pidFile);
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const before = process.env.PATH;
  process.env.PATH = `${world.slow}:${before ?? ""}`;
  const heard: string[] = [];
  const id = "cancel1";
  link.port.on("message", (m: { id?: string; ev?: string }) => {
    if (m.id === id) heard.push(String(m.ev));
  });
  link.port.postMessage({
    op: "read",
    id,
    route: "diff",
    session: "s_x",
    root: world.fixture.ws,
    query: "",
  });
  await until(
    () => fs.existsSync(world.pidFile) && fs.readFileSync(world.pidFile, "utf8").trim() !== "",
    "the read started git",
  );
  const pids = pidsOf(world.pidFile);
  link.port.postMessage({ op: "cancel", id });
  await sleep(400);
  process.env.PATH = before;
  check(
    "diff, a cancelled read: the git it started is killed, no answer is sent and no tag is reported",
    pids.length === 1 &&
      pids.every((pid) => !pidAlive(pid)) &&
      heard.length === 0 &&
      svc.reports.length === 0,
    `${JSON.stringify(pids.map((pid) => [pid, pidAlive(pid)]))} heard ${JSON.stringify(heard)} reports ${svc.reports.length}`,
  );
  check(
    "diff, a cancelled read: no git is started after the cancel",
    pidsOf(world.pidFile).length === 1,
  );
  link.close();
}

/** The repository's object files and whether an index lock is left. */
function gitObjects(ws: string): { objects: string[]; locked: boolean } {
  const names = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((entry) =>
        entry.isDirectory()
          ? names(join(dir, entry.name)).map((name) => `${entry.name}/${name}`)
          : [entry.name],
      );
  return {
    objects: names(join(ws, ".git", "objects")).sort(),
    locked: fs.existsSync(join(ws, ".git", "index.lock")),
  };
}

/** What a file's change is called in the whole read: git's name-status letters. */
const CHANGE = { ADDED: "A", MODIFIED: "M", DELETED: "D" } as const;

/** The diff repository means what its comments say: the daemon's own answers name each kind of
 *  change, and read each odd text as the port must (so a case that held nothing would not pass for
 *  one that held a shape). */
async function checkDiffFacts(fixture: Fixture): Promise<void> {
  const sid = await session(fixture.ws);
  const read = async (query: string): Promise<Record<string, unknown>> =>
    JSON.parse(
      (await daemonGet(`/api/session/${sid}/diff${query}`)).body.toString("utf8"),
    ) as Record<string, unknown>;
  const whole = (await read("")).files as Array<{ path: string; status: string }>;
  const wants: Array<[string, string]> = [
    ["src/app.py", CHANGE.MODIFIED],
    ["README.md", CHANGE.DELETED],
    ["fresh.txt", CHANGE.ADDED],
    ["fresh_dir/deep/x.txt", CHANGE.ADDED],
    ["data/pic.bin", CHANGE.MODIFIED],
    ["data/gone.bin", CHANGE.DELETED],
    ["old_name.txt", CHANGE.DELETED],
    ["new_name.txt", CHANGE.ADDED],
    ["staged_old.txt", CHANGE.DELETED],
    ["staged_new.txt", CHANGE.ADDED],
    ["staged_new_file.txt", CHANGE.ADDED],
    ["mode.sh", CHANGE.MODIFIED],
    ['"\\303\\251.txt"', CHANGE.MODIFIED],
    ['"\\346\\227\\245\\346\\234\\254.txt"', CHANGE.ADDED],
    ["link_file", CHANGE.ADDED],
    ["link_out", CHANGE.ADDED],
  ];
  const missing = wants.filter(
    ([path, status]) => !whole.some((file) => file.path === path && file.status === status),
  );
  check(
    "diff, the fixture: the daemon names a modified, an added, a deleted, a renamed (on disk and staged), a binary, an executable and a non-ASCII file, and an untracked file in a new folder",
    missing.length === 0,
    JSON.stringify(missing),
  );
  check(
    "diff, the fixture: an ignored file is not listed",
    !whole.some((file) => ["debug.log", "build/out.js", "ignored_latin.log"].includes(file.path)),
  );
  const lines = async (rel: string): Promise<string> =>
    JSON.stringify(
      ((await read(pathQuery(rel))).hunks as Array<{ lines: string[] }>).map((hunk) => hunk.lines),
    );
  const facts: Array<[string, string]> = [
    ["latin.txt", '[["-café","+café!"]]'],
    ["crlf.txt", '[["-b","+B"]]'],
    ["line_seps.txt", '[["-a","+a"]]'],
    ["cr.txt", '[["-x","+x"]]'],
    ["dash.txt", '[["+-- A"],["-++ b"]]'],
    ["fresh_latin.txt", '[["+café"]]'],
    ["ignored_latin.log", "[]"],
    ["fresh.bin", JSON.stringify([["+\u0000\u0001\u0002"]])],
    ["utf16.txt", '[["+there"]]'],
    ["bom.txt", '[["-two","+TWO"]]'],
    ["bom_first.txt", '[["-one","+ONE"]]'],
    ["crlf_latin.txt", '[["-x","+y"]]'],
    ["crlf16.txt", '[["-x","+y"]]'],
    ["nonl.txt", '[["-a","+b"]]'],
  ];
  for (const [rel, want] of facts) {
    const got = await lines(rel);
    check(`diff, the fixture: the daemon reads ${rel} as ${want}`, got === want, got);
  }
  check(
    "diff, the fixture: big_lines.txt has three hunks",
    ((await read(pathQuery("big_lines.txt"))).hunks as unknown[]).length === 3,
  );
}

async function caseDiffs(daemonSocket: string): Promise<void> {
  const repo = await timed("diff repository built", () =>
    diffRepoWorkspace(join(scratchDir("fsp-diff-"), "one")),
  );
  await timed("diff fixture facts", () => checkDiffFacts(repo));
  const objects = gitObjects(repo.ws);
  await diffWorld(daemonSocket, repo, repoDiffCases(), true);
  const after = gitObjects(repo.ws);
  check(
    "diff, reading a repository writes no object and leaves no lock behind (a full `git add` of the new files into the scratch index would write a blob for each)",
    JSON.stringify(after.objects) === JSON.stringify(objects.objects) && !after.locked,
    `${objects.objects.length} object file(s) before, ${after.objects.length} after; lock ${String(after.locked)}`,
  );
  const shapes = shapesWorkspaces(scratchDir("fsp-diff-shapes-"));
  for (const fixture of [shapes.uncommitted, shapes.plain, shapes.broken])
    await diffWorld(daemonSocket, fixture, shapeCases());
  await diffWorld(
    daemonSocket,
    repositoriesWorkspace(scratchDir("fsp-diff-repos-")),
    repositoriesCases(),
  );
  const inner = innerWorkspaces(scratchDir("fsp-diff-inner-"));
  await diffWorld(daemonSocket, inner.outer, [
    diffCase("", "the whole workspace"),
    ...pathCases(OUTER_PATHS),
  ]);
  await diffWorld(daemonSocket, inner.sub, [
    diffCase("", "the whole workspace"),
    ...pathCases(SUB_PATHS.filter((rel) => !rel.startsWith("../"))),
  ]);
  await diffWorld(
    daemonSocket,
    inner.sub,
    SUB_PATHS.filter((rel) => rel.startsWith("../")).map((rel) =>
      diffCase(pathQuery(rel), rel, "refuses"),
    ),
  );
  await diffWorld(daemonSocket, inner.linked, [
    diffCase("", "the whole workspace"),
    ...pathCases(["pkg/a.py", "pkg/new.py", "vendor/lib/v.py"]),
  ]);
  const quote = quotepathWorkspace(scratchDir("fsp-diff-quote-"));
  await diffWorld(daemonSocket, quote, [
    diffCase("", "the whole workspace"),
    ...pathCases(["é.txt", "a b.txt", "n\u0085l.txt", "plain.txt", "tab\tname.txt"]),
  ]);
  await diffWorld(daemonSocket, racyWorkspace(scratchDir("fsp-diff-racy-")), [
    diffCase("", "the whole workspace"),
    diffCase("?path=r.txt"),
  ]);
  await diffWorld(daemonSocket, bulkWorkspace(scratchDir("fsp-diff-bulk-")), [
    diffCase("", "2,200 changes"),
    diffCase("?path=bulk/f0001.txt"),
    diffCase("?path=fresh/g0001.txt"),
  ]);
  const failures = failureWorld();
  await timed("diff git missing and slow", () => caseGitMissingAndSlow(failures));
  await timed("diff git cancel", () => caseGitCancel(failures));
}

// ── the search group (sprint 716): /search and /search/replace
// ────────────────────────────────────

/** Files of the search workspace, beside `repoWorkspace`'s (README.md and `src/deep/nested/util.py`
 *  hold `needle`; `big_lines.txt` holds 2,500 lines of `line N`): every line ending, an unreadable
 *  kind of file, lines past 1,000 code points beside an astral character, words, case,
 *  regular-expression text, and 600 names. */
const SEARCH_FILES: Record<string, string | Buffer> = {
  "notes/crlf.txt": "alpha needle\r\nbeta\r\nneedle gamma\r\n",
  "notes/cr_only.txt": "one needle\rtwo needle\r",
  "notes/mixed_end.txt": "x needle\nlast needle\r",
  "notes/bom.txt": Buffer.concat([BOM, Buffer.from("needle after a mark\n")]),
  "notes/empty.txt": "",
  "notes/no_newline.txt": "needle at the end",
  "notes/tabs.txt": "\tneedle\t\n  needle  \n",
  "notes/long.txt": `${"a".repeat(990)}${"😀".repeat(8)}needle${"b".repeat(50)}\nshort needle\n`,
  "notes/long_ascii.txt": `${"x".repeat(1200)}needle\nneedle${"y".repeat(1100)}\n`,
  "notes/astral.txt": "😀 needle 😀\n𝒳needle𝒴\n",
  "notes/nul.txt": "needle\u0000 hidden\n",
  "notes/latin1.txt": Buffer.from([0x6e, 0x65, 0x65, 0x64, 0x6c, 0x65, 0xe9, 0x0a]),
  "notes/words.txt":
    "needle needles needle_x _needle xneedle needle. (needle) needle-needle Needle\n",
  "notes/folded.txt": "Straße STRASSE strasse ǅ ǆ Ǆ Σσς K kelvin K k ß ẞ ſ s\n",
  "notes/regex.txt":
    "price: 12 USD\nprice: 7 USD\nprice: x\nfoo123bar\nfoo_bar baz\nA.B*C\n(paren) [brack] {brace}\nend$ ^start | pipe\nthis is testing a thing\n",
  "notes/dup.txt": "aa aaa aaaa\nabab ababab\n",
  "notes/names🙂.txt": "needle\n",
  "notes/a b.txt": "needle in a name with a space\n",
  "src/lib/cart.ts":
    "export class Cart {\n  priceCents: number;\n  total(): number { return this.priceCents * 2; }\n}\n",
  "src/lib/menu.ts": "export const menu = { tea: { priceCents: 450 } };\n",
  "deep/a/b/c/needle_dir/x.txt": "needle\n",
  "sub/.gitignore": "hidden*.txt\n",
  "sub/hidden1.txt": "needle\n",
  "sub/visible.txt": "needle\n",
  "dollar.txt": "cost $5 and $10\nback\\slash tab\\t\n",
};

/** The search workspace: `repoWorkspace`'s tree, the files above, a folder of 600 names, a file
 * link (the walk leaves links out) and a folder the server cannot read. */
function searchWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  const { ws } = fixture;
  put(ws, SEARCH_FILES);
  for (let n = 0; n < 600; n++)
    put(ws, { [`names/namefile_${String(n).padStart(3, "0")}.txt`]: "x\n" });
  symlinkSync("README.md", join(ws, "link_file"));
  mkdirSync(join(ws, "locked"));
  writeFileSync(join(ws, "locked", "needle.txt"), "needle\n");
  fs.chmodSync(join(ws, "locked"), 0);
  return fixture;
}

/** What the host reads differently from Python: text holding U+0130, U+0131 and a code point
 * Unicode 17 assigns and 16 does not (`py_regex.ts`). */
function oddSearchWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  put(fixture.ws, {
    "turkish.txt": "İstanbul ığdır ıspanak İ I i ı needle\n",
    "unicode17.txt": "needle \u{16EA0} word\n",
    "plain.txt": "needle and I and i\n",
  });
  return fixture;
}

const unlockSearch = (fixture: Fixture): void => {
  fs.chmodSync(join(fixture.ws, "locked"), 0o700);
};

const searchPath = `/api/session/${CASE_SESSION}/search`;
const sget = (query: string, name = query, kind: ReadCase["kind"] = "serves"): ReadCase => ({
  name: `search GET ${name}`,
  target: `${searchPath}${query}`,
  kind,
});
const bodyText = (body: unknown): string =>
  typeof body === "string" ? body : JSON.stringify(body);
const spost = (body: unknown, name?: string, kind: ReadCase["kind"] = "serves"): ReadCase => ({
  name: `search POST ${name ?? bodyText(body).slice(0, 70)}`,
  target: searchPath,
  kind,
  method: "POST",
  body: bodyText(body),
});
const rpost = (body: unknown, name?: string, kind: ReadCase["kind"] = "serves"): ReadCase => ({
  name: `replace POST ${name ?? bodyText(body).slice(0, 70)}`,
  target: `${searchPath}/replace`,
  kind,
  method: "POST",
  body: bodyText(body),
});

function searchGetCases(): ReadCase[] {
  const served = [
    "?q=needle",
    "?q=NEEDLE&case=1",
    "?q=needle&word=1",
    "?q=needle&word=1&case=1",
    "?q=ne.dle&regex=1",
    "?q=ne.dle",
    "?q=needle&include=README*",
    "?q=needle&exclude=src",
    "?q=needle&include=*.md,*.py",
    "?q=needle&include=./README.md",
    "?q=needle&include=%20README*%20%2C%20notes%2Fcrlf.txt",
    "?q=needle&include=notes",
    "?q=needle&exclude=notes/*.txt",
    "?q=needle&exclude=[a-c]*",
    "?q=needle&exclude=sub",
    "?q=needle&include=deep",
    "?q=needle&include=,,",
    "?q=needle&exclude=%2Fsrc",
    "?q=needle&exclude=**/needle_dir",
    "?q=needle&include=src/**/*.py&exclude=src/deep/nested",
    "?q=deep",
    "?q=line",
    "?q=namefile",
    "?q=name&regex=1",
    "?q=nope",
    "?",
    "?q=",
    "?q=%20",
    "?q=needle&case=1&case=0",
    "?q=needle&regex=&regex=1",
    "?q=a&q=b",
    "?q=&q=needle",
    "?q=needle&regex=true",
    "?Q=needle",
    "?q=%C3%A9",
    "?q=caf%C3%A9",
    "?q=stra%C3%9Fe",
    "?q=STRASSE",
    "?q=%CE%A3",
    "?q=%CF%83",
    "?q=%CF%82",
    "?q=%E2%84%AA",
    "?q=k",
    "?q=K&case=1",
    "?q=%C7%85",
    "?q=%C7%86",
    "?q=%E1%BA%9E",
    "?q=%C5%BF",
    "?q=s",
    "?q=%F0%9F%98%80",
    "?q=%F0%9F%98%80%20needle",
    "?q=%F0%9D%92%B3needle",
    "?q=%5Cr",
    "?q=a%2Bb&regex=1",
    "?q=%24",
    "?q=%5C%24&regex=1",
    "?q=needle%20in",
    "?q=dollar",
    "?q=back%5Cslash",
    "?q=x%0Ay",
    "?q=PRICECENTS",
    "?q=priceCents&word=1",
    "?q=price&word=1&case=1",
    "?q=%F0%9F%99%82",
    "?q=a%20b",
  ];
  return [
    ...served.map((query) => sget(query)),
    sget("?q=%24&regex=1", "?q=$&regex=1 (can match nothing)", "delegates"),
  ];
}

function searchRegexCases(): ReadCase[] {
  const regex = (
    pattern: string,
    flags = "",
    kind: ReadCase["kind"] = "serves",
    name = pattern,
  ): ReadCase =>
    sget(`?q=${encodeURIComponent(pattern)}&regex=1${flags}`, `regex ${name}${flags}`, kind);
  const served = [
    String.raw`price:\s\d+`,
    String.raw`\d{2,}`,
    String.raw`foo\w+`,
    "^needle",
    "needle$",
    String.raw`needle\b`,
    String.raw`\bneedle\b`,
    "(needle|NEEDLE)",
    "n(e+)dle",
    "a{2,3}",
    "a+?",
    String.raw`[A-C]\.[A-C]`,
    String.raw`\(paren\)`,
    String.raw`\[brack\]`,
    String.raw`\{brace\}`,
    String.raw`end\$`,
    String.raw`\^start \| pipe`,
    "[a-z]+ing",
    String.raw`[^a-z ]+`,
    "needle(?=s)",
    "needle(?!s)",
    "(?:ab)+",
    String.raw`[\w.-]+@?`,
    String.raw`\s+needle`,
    String.raw`[\d]+`,
    "[-a]b",
    "[a-]b",
    String.raw`a\.b`,
    String.raw`x{2}`,
    "{brace}",
    "a{",
    "a{x}",
    "a{}",
    "}",
    "]",
    "(needle)(s)?",
    "(a|b)+c",
    String.raw`\Dneedle`,
    String.raw`\Sneedle\S`,
    String.raw`\Wneedle`,
    String.raw`\t`,
    "[ \\t]needle",
    "[+*?]",
    "[.]",
    "[$^]",
    "é+",
  ];
  const delegates = [
    "needle|",
    "(?x)",
    "[é]",
    "x*",
    "a?",
    "(?i)needle",
    "(?P<n>needle)",
    String.raw`(a)\1`,
    "(?<=a)b",
    String.raw`\Aneedle`,
    String.raw`needle\Z`,
    "(?>a)b",
    "a*+b",
    "a++",
    "(?#note)needle",
    String.raw`\x41`,
    String.raw`\0`,
    "(a*)*",
    "needle{,2}",
    String.raw`\Bneedle`,
    "[é]b",
    "[\\D]",
    "[a-c-e]",
    "[[]",
    "[]a]",
    "(?=a)",
    String.raw`\b`,
    "a|b|",
  ];
  const refused = [
    "(",
    ")",
    "[",
    "*a",
    "+a",
    "a**",
    "a{2,1}",
    "\\",
    "(?",
    "[z-a]",
    String.raw`\q`,
    String.raw`\8`,
    "(?P<n",
    "?",
  ];
  return [
    ...served.map((pattern) => regex(pattern)),
    ...served.slice(0, 12).map((pattern) => regex(pattern, "&case=1")),
    ...served.slice(0, 6).map((pattern) => regex(pattern, "&word=1")),
    ...delegates.map((pattern) => regex(pattern, "", "delegates")),
    ...refused.map((pattern) => regex(pattern, "", "refuses")),
  ];
}

function searchPostCases(): ReadCase[] {
  const buffers = {
    "src/deep/nested/util.py": "OTHER = 9\nOTHER\n",
    "new.txt": "OTHER",
    "README.md": "# Changed in the editor\nfind the needle there\n",
  };
  return [
    spost({ q: "needle" }),
    spost({ q: "NEEDLE", case: true }),
    spost({ q: "needle", word: true, case: true, include: "README*" }),
    spost({ q: "OTHER", buffers }),
    spost({ q: "needle", buffers }),
    spost({ q: "needle", regex: "1", buffers }),
    spost({ q: "Ne.dle", regex: true }),
    spost({ q: "needle", exclude: "notes,names,sub" }),
    spost({}),
    spost("null", "null"),
    spost("", "an empty body"),
    spost("[]", "an array"),
    spost('"text"', "a string"),
    spost(' {"q":"needle"} ', "a body in blanks"),
    spost({ q: "needle", case: "1" }),
    spost({ q: "needle", case: "0" }),
    spost({ q: "needle", x: [1, { y: 2 }], z: null }, "unknown keys"),
    spost('{"q":"needle","q":"NEEDLE","case":true}', "a repeated key"),
    spost('{"q":"caf\\u00e9"}', "a \\u escape"),
    spost(
      { q: "needle", buffers: { "README.md": 5, "notes/crlf.txt": "needle\r\nneedle\r\n" } },
      "a buffer that is not text is left out",
    ),
    spost({ q: "needle", buffers: null }, "buffers null"),
    spost({ q: "needle", buffers: ["a"] }, "buffers an array"),
    spost(
      { q: "needle", buffers: { "README.md": "needle\r" } },
      "a buffer ending in a carriage return",
    ),
    spost({ q: "needle", buffers: { "README.md": "" } }, "an empty buffer"),
    spost(
      { q: "needle", buffers: { "README.md": "🙂 needle 🙂\n".repeat(3) } },
      "a buffer of astral text",
    ),
    spost(
      { q: "line", buffers: { "big_lines.txt": "line 1\n" } },
      "a buffer shortens the capped file",
    ),
    spost(
      {
        q: "needle",
        buffers: { "README.md": `${"n".repeat(999)}needle\nneedle ${"é".repeat(2000)}\n` },
      },
      "a long buffer",
    ),
    spost({ q: 5 }, "a number for q", "delegates"),
    spost({ q: true }, "a boolean for q reads as 1"),
    spost({ q: null }, "null for q", "delegates"),
    spost({ q: "needle", regex: 1 }, "a number for a flag", "delegates"),
    spost({ q: "needle", include: null }, "null for a glob", "delegates"),
    spost({ q: "needle", x: 12345678901234567890 }, "a big integer", "delegates"),
    spost('{"q":"needle","x":1e400}', "an exponent past a double", "refuses"),
    spost('{"q":"\\ud83d\\ude00"}', "a surrogate pair escape", "delegates"),
    spost("not json", "not JSON", "refuses"),
    spost({ q: "(", regex: true }, "a pattern Python refuses", "refuses"),
    spost({ q: "x", include: "[" }, "a glob that is a literal bracket"),
    spost({ q: "x", include: "[z-a]" }, "a glob Python refuses", "refuses"),
    spost({ q: "x", exclude: "[a-c-e]" }, "a glob class outside the host's subset", "delegates"),
  ];
}

function replaceCases(): ReadCase[] {
  const one = { q: "needle", replace: "HAY", path: "src/deep/nested/util.py", line: 2, index: 0 };
  const buffered = {
    q: "OTHER",
    replace: "X",
    buffers: { "src/deep/nested/util.py": "OTHER = 9\n" },
  };
  return [
    rpost({ q: "needle", replace: "HAY" }),
    rpost({ q: "needle", replace: "HAY", path: "README.md" }),
    rpost(one),
    rpost({ q: "ne(e)dle", regex: true, case: true, replace: "[$1]" }),
    rpost(buffered),
    rpost({ q: "x", replace: "y", path: "nope.txt" }),
    rpost("null", "null"),
    rpost({}),
    rpost({ q: "needle", replace: "HAY", index: 0 }, "index with no path"),
    rpost({ q: "needle", replace: "HAY", index: 1, line: 1, path: "notes/words.txt" }),
    rpost({ q: "needle", replace: "HAY", index: 2, path: "notes/words.txt" }),
    rpost({ q: "needle", replace: "HAY", line: 2 }, "line with no path"),
    rpost({ q: "needle", replace: "HAY", line: 0 }),
    rpost({ q: "needle", replace: "HAY", line: -1 }),
    rpost({ q: "needle", replace: "HAY", index: -1, path: "notes/words.txt" }),
    rpost(
      { q: "needle", replace: "HAY", line: "2", path: "notes/crlf.txt" },
      "a string line is none",
    ),
    rpost(
      '{"q":"needle","replace":"HAY","line":2.0,"path":"notes/crlf.txt"}',
      "a float line is none",
    ),
    rpost(
      '{"q":"needle","replace":"HAY","line":2e0,"path":"notes/crlf.txt"}',
      "an exponent line is none",
    ),
    rpost({ q: "needle", replace: "HAY", index: null, path: "README.md" }, "index null"),
    rpost({ q: "needle", replace: "HAY", path: "" }, "an empty path"),
    rpost({ q: "needle", replace: "HAY", path: null }, "path null"),
    rpost({ q: "needle", replace: "HAY", path: "README.md/" }, "a trailing slash"),
    rpost({ q: "needle", replace: "HAY", path: "./README.md" }, "a dot segment"),
    rpost({ q: "needle", replace: "HAY", path: "src//deep/nested/util.py" }, "a double slash"),
    rpost({ q: "needle", replace: "HAY", path: "src/../README.md" }, "a dot-dot segment"),
    rpost({ q: "needle", replace: "HAY", path: "link_file" }, "a link to a file"),
    rpost({ q: "needle", replace: "HAY", path: "src" }, "a folder"),
    rpost(
      { q: "needle", replace: "HAY", path: "new.txt", buffers: { "new.txt": "needle\n" } },
      "a buffer for a file that is not on disk",
    ),
    rpost(
      { q: "needle", replace: "HAY", buffers: { "README.md": "needle\n", "nope.txt": "needle\n" } },
      "buffers, one for a file the walk does not reach",
    ),
    rpost({ q: "needle", replace: "HAY", include: "*.md" }),
    rpost({ q: "needle", replace: "HAY", exclude: "notes,names" }),
    rpost({ q: "needle", replace: "Needle", case: true, word: true }),
    rpost({ q: "needle", replace: "", exclude: "notes" }, "an empty replacement"),
    rpost(
      { q: "needle", replace: "$1 $& $$ \\n \\t \\\\ \\x" },
      "a literal search keeps `$` and a backslash",
    ),
    rpost(
      {
        q: "(ne)(e)dle",
        regex: true,
        replace: "$2$1 $& $$ $0 $3 $10 $<n> $<x \\n\\t\\\\\\x",
        path: "README.md",
      },
      "every form of a regex replacement",
    ),
    rpost(
      {
        q: "(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)",
        regex: true,
        case: true,
        replace: "$11|$1|$10|$01",
        buffers: { "README.md": "abcdefghijk\n" },
        path: "README.md",
      },
      "two-digit groups",
    ),
    rpost({ q: "price: (\\d+)", regex: true, replace: "cost=$1", path: "notes/regex.txt" }),
    rpost(
      { q: "(a)+", regex: true, replace: "x", path: "notes/dup.txt" },
      "a group under a quantifier, no `$`",
    ),
    rpost(
      { q: "(a)+", regex: true, replace: "[$1]", path: "notes/dup.txt" },
      "a group under a quantifier, `$1`",
      "delegates",
    ),
    rpost(
      { q: "(ab)+", regex: true, replace: "[$1]", path: "notes/dup.txt" },
      "a group under a quantifier, `$1` again",
      "delegates",
    ),
    rpost({ q: "ne+dle", regex: true, replace: "$$&", path: "README.md" }),
    rpost(
      { q: "needle", regex: true, replace: "é$é", path: "README.md" },
      "a `$` before a non-ASCII character",
      "delegates",
    ),
    rpost(
      { q: "needle", regex: true, replace: "$²", path: "README.md" },
      "a `$` before a superscript digit",
      "refuses",
    ),
    rpost(
      { q: "needle", regex: "1", replace: "X", path: "README.md" },
      "regex as a string reads false",
    ),
    rpost(
      { q: "needle", regex: 1, replace: "X", path: "README.md" },
      "regex as a number reads false",
    ),
    rpost(
      { q: "NEEDLE", case: "yes", replace: "X", path: "README.md" },
      "case as a string reads false",
    ),
    rpost({ q: "needle", replace: "😀", path: "README.md" }, "an astral replacement"),
    rpost({ q: "needle", replace: "HAY", path: "notes/crlf.txt" }, "CRLF kept"),
    rpost({ q: "needle", replace: "HAY", path: "notes/cr_only.txt" }, "a lone carriage return"),
    rpost({ q: "needle", replace: "HAY", path: "notes/mixed_end.txt" }),
    rpost({ q: "needle", replace: "HAY", path: "notes/bom.txt" }),
    rpost({ q: "needle", replace: "HAY", path: "notes/no_newline.txt" }),
    rpost({ q: "needle", replace: "HAY", path: "notes/nul.txt" }, "a file with a NUL byte"),
    rpost({ q: "needle", replace: "HAY", path: "notes/latin1.txt" }, "a file that is not UTF-8"),
    rpost({ q: "needle", replace: "HAY", path: "data/pic.bin" }, "a binary file"),
    rpost({ q: "(", regex: true, replace: "x" }, "a pattern Python refuses", "refuses"),
    rpost({ q: "x", replace: "y", path: "../outside" }, "a path outside", "refuses"),
    rpost({ q: "x", replace: "y", path: "/etc/passwd" }, "an absolute path", "refuses"),
    rpost({ q: "x", replace: "y", path: "a\u0000b" }, "a NUL in the path", "refuses"),
    rpost(
      { q: "x", replace: "y", path: "link_out/secret.txt" },
      "a link out of the workspace",
      "refuses",
    ),
    rpost({ q: "x", replace: "y", include: "[" }, "a glob that is a literal bracket"),
    rpost({ q: "x", replace: "y", include: "[z-a]" }, "a glob Python refuses", "refuses"),
    rpost("not json", "not JSON", "refuses"),
    rpost({ q: 5, replace: "y" }, "a number for q", "delegates"),
    rpost(
      { q: "needle", replace: 5, path: "README.md" },
      "a number for the replacement",
      "delegates",
    ),
    rpost({ q: "needle", replace: "y", path: 5 }, "a number for the path", "delegates"),
    rpost(
      { q: "needle", replace: "y", line: true, path: "README.md" },
      "a boolean line",
      "delegates",
    ),
    rpost({ q: "needle", replace: "y", path: ["a"] }, "an array path", "delegates"),
    rpost({ q: "needle", replace: "y", include: [] }, "an empty array for a glob"),
  ];
}

/** The cases the host reads and answers differently from Python and so leaves to the daemon: a text
 * with U+0130, U+0131 or a word-class difference. */
function oddSearchCases(): ReadCase[] {
  return [
    sget("?q=i&exclude=big_lines.txt", "?q=i, a text holding U+0130 and U+0131", "delegates"),
    sget("?q=I&case=1", "?q=I&case=1 is the same under case"),
    sget("?q=i&case=1&exclude=big_lines.txt", "?q=i&case=1"),
    sget("?q=%C4%B0", "?q=U+0130", "delegates"),
    sget("?q=%C4%B0&case=1", "?q=U+0130 under case"),
    sget("?q=%C4%B1&case=1", "?q=U+0131 under case"),
    sget("?q=%C4%B1", "?q=U+0131", "delegates"),
    sget("?q=needle", "?q=needle: no `i`, so the text is not guarded"),
    sget("?q=needle&word=1", "?q=needle&word=1, a text holding U+16EA0", "delegates"),
    sget("?q=needle&word=1&case=1", "word and case", "delegates"),
    sget("?q=%5Cw%2B&regex=1&exclude=big_lines.txt", "?q=\\w+", "delegates"),
    sget("?q=%5Cd&regex=1&exclude=big_lines.txt", "?q=\\d", "delegates"),
    sget("?q=x%5Cs&regex=1", "?q=x\\s (no word class)"),
    sget("?q=%5Cbneedle&regex=1", "?q=\\bneedle", "delegates"),
    rpost(
      { q: "i", replace: "j", path: "turkish.txt" },
      "a replace over a guarded text",
      "delegates",
    ),
    rpost({ q: "i", replace: "j", path: "plain.txt" }, "a replace over a text that is not guarded"),
    rpost({ q: "i", replace: "j", path: "plain.txt", case: true }),
    rpost(
      { q: "needle", word: true, replace: "j", path: "unicode17.txt" },
      "a whole-word replace over U+16EA0",
      "delegates",
    ),
    rpost({ q: "needle", word: true, replace: "j", path: "plain.txt" }),
  ];
}

/** One workspace's cases, the three answerers and the checks of the read group. */
async function searchWorld(
  daemonSocket: string,
  fixture: Fixture,
  cases: ReadCase[],
  refusals = false,
): Promise<void> {
  const opened = await openWorld(daemonSocket, fixture);
  for (const c of cases) await runReadCase(opened.world, c);
  if (refusals)
    await caseReadRefusals(opened.world, opened.real, opened.hostLink, [["search", "search?q=a"]]);
  opened.close();
}

/** The cases the host answers whatever the daemon's answer is for a request it refuses: a session
 * or a workspace the daemon cannot serve, for a POST. */
async function caseSearchRefusals(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-search-gone-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  const svc = newService();
  svc.service.attachHostLink(1, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  for (const [what, id] of [
    ["a session the daemon does not know", "s_nope"],
    ["a workspace that is gone", sid],
  ] as const) {
    for (const [route, rest, body] of [
      ["search", "search", '{"q":"a"}'],
      ["replace", "search/replace", '{"q":"a","replace":"b"}'],
    ] as const) {
      const target = `/api/session/${id}/${rest}`;
      const direct = await daemonCall(target, "POST", body);
      const routed = rawOf(
        await routedDaemon(real, hostLink).request({
          path: target,
          method: "POST",
          body,
          deadlineMs: 30_000,
        }),
      );
      check(
        `${route} POST of ${what}: the daemon's 404 and its text, through the window host`,
        direct.status === 404 && sameAnswer(routed, direct),
        `${direct.status} ${direct.body.toString("utf8")}`,
      );
      row(route, `refusal: ${what}`, answerHashOf(direct), answerHashOf(routed));
    }
  }
  channel.port1.close();
  real.destroy();
}

// ── a body past the daemon's 4 MiB cap, and a body under it
// ───────────────────────────────────────

/** The daemon's `_MAX_BODY_BYTES`. */
const DAEMON_BODY_CAP = 4 * 1024 * 1024;

/** `n` lines of about 60 bytes each, every seventh holding `needle`, and one holding
 * `zz_unique_716` at line 100,000. */
function bigText(lines: number): string {
  return (
    Array.from({ length: lines }, (_, i) =>
      i === 99_999
        ? `row ${i} zz_unique_716 ${"x".repeat(40)}`
        : `row ${i} ${i % 7 === 0 ? "needle" : "hay"} ${"x".repeat(40)}`,
    ).join("\n") + "\n"
  );
}

/** What the daemon says to a POST declared over its cap: the head only is sent, as the
 * characterization sends it, since the daemon answers before it reads a byte. */
function daemonRefusesSize(
  route: string,
  sid: string,
  declared: number,
): Promise<{ status: number; body: string }> {
  const base = new URL(local.baseUrl);
  return new Promise((resolve, reject) => {
    const socket = net.connect(Number(base.port), base.hostname, () => {
      socket.write(
        `POST /api/session/${sid}/${route} HTTP/1.1\r\nHost: ${base.host}\r\nContent-Type: application/json\r\nContent-Length: ${declared}\r\nConnection: close\r\n\r\n`,
      );
    });
    let text = "";
    socket.on("data", (chunk: Buffer) => {
      text += chunk.toString("utf8");
    });
    socket.on("error", reject);
    socket.on("close", () =>
      resolve({
        status: Number(/^HTTP\/1\.[01] (\d+)/.exec(text)?.[1] ?? 0),
        body: text.slice(text.indexOf("\r\n\r\n") + 4),
      }),
    );
  });
}

const PYTHON_SEARCH = [
  "import json, sys",
  "from pathlib import Path",
  "from daemon.workspace import search",
  "args = json.load(open(sys.argv[2]))",
  "root = Path(sys.argv[1])",
  "kind = args.pop('kind')",
  "if kind == 'search':",
  "    out = search.workspace_search(root, args['q'], regex=args.get('regex', False), case=args.get('case', False), word=args.get('word', False), buffers=args.get('buffers'))",
  "else:",
  "    out = search.workspace_replace(root, args['q'], args.get('replace', ''), regex=args.get('regex', False), case=args.get('case', False), word=args.get('word', False), path=args.get('path'), buffers=args.get('buffers'))",
  "print(json.dumps(out))",
].join("\n");

/** The daemon's own `workspace_search` or `workspace_replace`, run in Python on a request file, as
 * JSON text: the oracle for a body the daemon refuses. */
function daemonSearchFunction(root: string, request: Record<string, unknown>): string {
  const dir = scratchDir("fsp-search-oracle-");
  const file = join(dir, "request.json");
  writeFileSync(file, JSON.stringify(request));
  const done = spawnSync(
    "uv",
    ["run", "--project", "../substrate", "python", "-W", "ignore", "-c", PYTHON_SEARCH, root, file],
    { cwd: join(__dirname, ".."), encoding: "utf8", maxBuffer: 1 << 30 },
  );
  if (done.status !== 0)
    throw new Error(`the daemon's search function failed: ${done.stderr.slice(-400)}`);
  return JSON.stringify(JSON.parse(done.stdout.trim().split("\n").pop() ?? ""));
}

const normalised = (raw: Raw | null): string =>
  raw === null ? "refused" : JSON.stringify(JSON.parse(raw.body.toString("utf8")));

/** One 7 MB request: the daemon's 413, the service host's answer against the daemon's own function,
 * the window host's routing and the tags. */
async function checkLargeRequest(
  world: ReadWorld,
  fixture: Fixture,
  [route, rest, body]: [string, string, Record<string, unknown>],
): Promise<void> {
  const text = JSON.stringify(body);
  const label = `${route}, a ${(Buffer.byteLength(text) / 1e6).toFixed(1)} MB body (${String(body.q).slice(0, 28)})`;
  const refusal = await daemonRefusesSize(rest, world.session, Buffer.byteLength(text));
  check(
    `${label}: the daemon refuses the size with 413 and its text`,
    refusal.status === 413 &&
      refusal.body === `{"error":"request body over ${DAEMON_BODY_CAP} bytes"}`,
    `${refusal.status} ${refusal.body}`,
  );
  const reportsBefore = world.service.reports.length;
  const raw = await rawRead(world.link, route, world.session, fixture.ws, "", text);
  world.asked.length = 0;
  const routed = rawOf(
    await world.routed.request({
      path: `/api/session/${world.session}/${rest}`,
      method: "POST",
      body: text,
      deadlineMs: 60_000,
    }),
  );
  const want = daemonSearchFunction(fixture.ws, { kind: route, ...body });
  check(
    `${label}: the daemon's own function finds a file in the buffer (the answer is not empty)`,
    (JSON.parse(want) as { files: unknown[] }).files.length > 0,
    want.slice(0, 120),
  );
  check(
    `${label}: the service host answers 200 with the daemon's own function's answer`,
    raw !== null && raw.status === 200 && normalised(raw) === want,
    raw === null ? "refused" : `${raw.status} ${raw.length}`,
  );
  check(
    `${label}: the window host answers the same, and the daemon was asked for no ${route}`,
    sameAnswer(routed, raw ?? routed) &&
      normalised(routed) === want &&
      world.asked.filter((asked) => ROUTE_PATH.test(asked)).length === 0,
    JSON.stringify(world.asked),
  );
  const reports = world.service.reports.slice(reportsBefore);
  check(
    `${label}: the tag reported is the daemon's, once for each of the two reads`,
    reports.length === 2 &&
      reports.every(
        (r) =>
          r.name === (route === "search" ? Signal.FILES_SEARCHED : Signal.FILES_REPLACE_PREPARED),
      ),
    JSON.stringify(reports.map((r) => r.name)),
  );
  row(route, `the 7 MB body: ${String(body.q).slice(0, 28)}`, hash(want), hash(normalised(raw)));
}

/** A search or a replace carrying a 7 MB unsaved buffer: the daemon refuses it with a 413 before it
 *  reads a byte; the service host answers it, equal to the daemon's own function run on the same
 *  request; the window host's routing answers the same with the daemon asked for no search. */
async function caseSearchLarge(daemonSocket: string): Promise<void> {
  const fixture = searchWorkspace(join(scratchDir("fsp-search-large-"), "one"));
  try {
    const opened = await openWorld(daemonSocket, fixture);
    const { world } = opened;
    const big = bigText(135_000);
    check(
      "search, the 7 MB buffer is over the daemon's cap",
      Buffer.byteLength(big) > 7_000_000 && Buffer.byteLength(big) > DAEMON_BODY_CAP,
      `${Buffer.byteLength(big)} bytes`,
    );
    const requests: Array<[string, string, Record<string, unknown>]> = [
      ["search", "search", { q: "zz_unique_716", buffers: { "notes/tabs.txt": big } }],
      [
        "search",
        "search",
        { q: "needle", case: true, buffers: { "notes/tabs.txt": big, "README.md": "needle\n" } },
      ],
      [
        "search",
        "search",
        {
          q: "ro[w]\\s\\d+ (?:needle|zz_unique_716)",
          regex: true,
          word: true,
          buffers: { "notes/tabs.txt": big },
        },
      ],
      [
        "replace",
        "search/replace",
        { q: "zz_unique_716", replace: "ZZ", buffers: { "notes/tabs.txt": big } },
      ],
      [
        "replace",
        "search/replace",
        {
          q: "(row) 1000\\d\\b",
          regex: true,
          replace: "$1 ten-thousand",
          path: "notes/tabs.txt",
          buffers: { "notes/tabs.txt": big },
        },
      ],
    ];
    for (const request of requests)
      await timed(`large request ${request[0]}: ${String(request[2].q).slice(0, 28)}`, () =>
        checkLargeRequest(world, fixture, request),
      );
    opened.close();
    // A body just under the cap is the daemon's to answer, and the host answers it equal.
    const under = Math.floor((DAEMON_BODY_CAP - 200) / 70);
    const near = await openWorld(daemonSocket, fixture);
    await runReadCase(
      near.world,
      spost(
        {
          q: "zz_unique_716",
          buffers: {
            "near.txt": `${Array.from({ length: under }, (_, i) => `r${i}`.padEnd(68, "x")).join("\n")}\nzz_unique_716\n`,
          },
        },
        "a body just under 4 MiB",
      ),
    );
    near.close();
  } finally {
    unlockSearch(fixture);
  }
}

/** A search the window host cancels answers nothing and reports nothing. The workspace is 40,000
 * files, so the search is still walking when the cancel arrives. */
async function caseSearchCancel(): Promise<void> {
  const base = scratchDir("fsp-search-cancel-");
  const ws = join(base, "ws");
  for (let folder = 0; folder < 40; folder++) {
    mkdirSync(join(ws, `d${folder}`), { recursive: true });
    for (let n = 0; n < 1000; n++) writeFileSync(join(ws, `d${folder}`, `f${n}.txt`), "hay\n");
  }
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const heard: string[] = [];
  const id = "cancel-search";
  link.port.on("message", (m: { id?: string; ev?: string }) => {
    if (m.id === id) heard.push(String(m.ev));
  });
  const began = Date.now();
  const whole = await rawRead(link, "search", "s_x", ws, "q=needle");
  const took = Date.now() - began;
  check(
    "search, a whole read of 40,000 files answers (the control: it takes long enough for a cancel to land first)",
    whole !== null && whole.status === 200 && took > 200,
    `${took} ms`,
  );
  svc.reports.length = 0;
  link.port.postMessage({
    op: "read",
    id,
    route: "search",
    session: "s_x",
    root: ws,
    query: "q=needle",
  });
  await sleep(40);
  link.port.postMessage({ op: "cancel", id });
  await sleep(took + 600);
  check(
    "search, a cancelled read answers nothing and reports no tag",
    heard.length === 0 && svc.reports.length === 0,
    `heard ${JSON.stringify(heard)}; ${svc.reports.length} report(s)`,
  );
  link.close();
}

// ── the pattern: the daemon's `search_regex` against the host's, over generated patterns ─────────

const PYTHON_PATTERNS = [
  "import json, random, signal, sys",
  "from daemon.workspace import listing, search",
  "seed, count = int(sys.argv[1]), int(sys.argv[2])",
  "rng = random.Random(seed)",
  "LETTERS = ['a','b','c','A','B','i','I','k','K','s','S','é','É','ß','ſ','\\u212a','İ','ı','Σ','σ','ς','ǅ','ǆ','😀','1','2','_','-',' ','.','\\t','x','y']",
  "SUBJ = LETTERS + ['\\r','e\\u0301','\\u0345','\\u00a0','\\u2003','\\u0085','\\u2028','Z','z','0',':','/','{','}','[',']','(',')','+','*','?','|','^','$','\\\\']",
  "ESC = [r'\\d',r'\\w',r'\\s',r'\\D',r'\\W',r'\\S',r'\\.',r'\\\\',r'\\-',r'\\/',r'\\t',r'\\n',r'\\r',r'\\f',r'\\v',r'\\+',r'\\*',r'\\(',r'\\)',r'\\[',r'\\]',r'\\{',r'\\}',r'\\|',r'\\^',r'\\$',r'\\?',r'\\ ',r'\\_',r'\\b']",
  "PIECES = ['a','b','i','I','z','k','s','0','9','_','.',' ','\\\\d','\\\\w','\\\\s','\\\\.','\\\\]','\\\\\\\\','\\\\-','a-z','A-Z','0-9','a-f','h-k','H-K','A-f','-','^','\\\\t','!-/','x-z','Z']",
  "def cls():",
  "    return '[' + ('^' if rng.random() < .3 else '') + ''.join(rng.choice(PIECES) for _ in range(rng.randint(1, 4))) + ']'",
  "def quant():",
  "    return rng.choice(['', '', '', '*', '+', '?', '{2}', '{1,3}', '{2,}', '{0,2}', '*?', '+?', '??', '{1,2}?'])",
  "def atom(d):",
  "    r = rng.random()",
  "    if r < .30: return rng.choice(LETTERS)",
  "    if r < .36: return '.'",
  "    if r < .50: return rng.choice(ESC)",
  "    if r < .62: return cls()",
  "    if r < .66: return rng.choice(['^', '$'])",
  "    if d < 3 and r < .90: return rng.choice(['(', '(?:', '(?:', '(?=', '(?!']) + alt(d + 1) + ')'",
  "    return rng.choice(LETTERS + ['}', ']', '{'])",
  "def piece(d):",
  "    a = atom(d)",
  "    return a + ('' if a in ('^', '$', '\\\\b') or a.startswith('(?=') or a.startswith('(?!') else quant())",
  "def seq(d): return ''.join(piece(d) for _ in range(rng.randint(1, 4)))",
  "def alt(d): return '|'.join(seq(d) for _ in range(rng.choice([1, 1, 1, 2, 3])))",
  "def lines_for(q):",
  "    pool = [c for c in q if not c.isspace() and c not in '\\\\[](){}|*+?^$.']",
  "    return [''.join(rng.choice(SUBJ if rng.random() < .35 or not pool else pool + list('ab i')) for _ in range(rng.randint(0, 12))) for _ in range(14)]",
  "class Slow(Exception): pass",
  "def alarm(*_): raise Slow()",
  "signal.signal(signal.SIGALRM, alarm)",
  "cases = []",
  "for _ in range(count):",
  "    regex = rng.random() < .85",
  "    q = alt(0) if regex else ''.join(rng.choice(LETTERS) for _ in range(rng.randint(1, 4)))",
  "    flags = dict(regex=regex, case=rng.random() < .35, word=rng.random() < .2)",
  "    lines = lines_for(q)",
  "    try:",
  "        rx = search.search_regex(q, regex=flags['regex'], case=flags['case'], word=flags['word'])",
  "    except listing.SearchQueryError as exc:",
  "        cases.append({'q': q, **flags, 'lines': lines, 'error': str(exc)}); continue",
  "    try:",
  "        signal.setitimer(signal.ITIMER_REAL, 0.3)",
  "        spans = [[[search.utf16_index(line, m.start()), search.utf16_index(line, m.end())] for m in rx.finditer(line) if m.end() > m.start()] for line in lines]",
  "    except Slow:",
  "        continue",
  "    finally:",
  "        signal.setitimer(signal.ITIMER_REAL, 0)",
  "    cases.append({'q': q, **flags, 'lines': lines, 'spans': spans})",
  "print(json.dumps(cases))",
].join("\n");

interface PatternCase {
  q: string;
  regex: boolean;
  case: boolean;
  word: boolean;
  lines: string[];
  spans?: number[][][];
  error?: string;
}

/** The daemon's `search_regex` (3.14.4, `re`) and the host's pattern (`py_regex.ts`, V8) over
 *  generated patterns, flags and lines: every pattern the host answers matches every line as Python
 *  does (the same ranges, in UTF-16 units), and the host answers no pattern Python refuses. What
 *  the host does not read is the daemon's, and counted by its reason. */
function caseSearchPatterns(): void {
  const reasons = new Map<string, number>();
  const totals = {
    cases: 0,
    answered: 0,
    refusedPattern: 0,
    refusedText: 0,
    pythonErrors: 0,
    bad: 0,
  };
  for (const seed of [716, 717, 718, 719]) {
    const began = performance.now();
    const done = spawnSync(
      "uv",
      [
        "run",
        "--project",
        "../substrate",
        "python",
        "-W",
        "ignore",
        "-c",
        PYTHON_PATTERNS,
        String(seed),
        "2500",
      ],
      { cwd: join(__dirname, ".."), encoding: "utf8", maxBuffer: 1 << 30 },
    );
    if (done.status !== 0)
      throw new Error(`the pattern generator failed: ${done.stderr.slice(-400)}`);
    noteTime(currentGroup, `patterns: python generator, seed ${seed}`, began);
    const compared = performance.now();
    for (const item of JSON.parse(done.stdout.trim().split("\n").pop() ?? "[]") as PatternCase[])
      comparePattern(item, totals, reasons);
    noteTime(currentGroup, `patterns: host compare, seed ${seed}`, compared);
  }
  console.log(
    `  patterns: ${JSON.stringify(totals)}; refused by the host, by reason: ${JSON.stringify([...reasons].sort((a, b) => b[1] - a[1]))}`,
  );
  check(
    "patterns: over 9,000 generated cases the host answers at least 3,000, each equal to Python's matches line by line, and never a pattern Python refuses",
    totals.cases >= 9_000 && totals.answered >= 3_000 && totals.bad === 0,
    JSON.stringify(totals),
  );
  row(
    "search",
    "patterns: matches of generated patterns over generated lines",
    hash(`${totals.cases}`),
    hash(`${totals.cases}`),
  );
}

interface PatternTotals {
  cases: number;
  answered: number;
  refusedPattern: number;
  refusedText: number;
  pythonErrors: number;
  bad: number;
}

/** One generated case: the host's compile and matches against Python's. */
function comparePattern(
  item: PatternCase,
  totals: PatternTotals,
  reasons: Map<string, number>,
): void {
  totals.cases += 1;
  if (item.error !== undefined) totals.pythonErrors += 1;
  let compiled: ReturnType<typeof compileQuery>;
  try {
    compiled = compileQuery({
      q: item.q,
      regex: item.regex,
      caseSensitive: item.case,
      word: item.word,
    });
  } catch (err) {
    if (!(err instanceof Unsupported)) throw err;
    totals.refusedPattern += 1;
    reasons.set(err.message, (reasons.get(err.message) ?? 0) + 1);
    return;
  }
  if (item.error !== undefined) {
    totals.bad += 1;
    console.log(
      `  the host compiled a pattern Python refuses (${item.error}): ${JSON.stringify(item)}`,
    );
    return;
  }
  let got: Array<Array<[number, number]>>;
  try {
    got = item.lines.map((line) => spansOf(compiled, line));
  } catch (err) {
    if (!(err instanceof Unsupported)) throw err;
    totals.refusedText += 1;
    return;
  }
  totals.answered += 1;
  if (JSON.stringify(got) !== JSON.stringify(item.spans)) {
    totals.bad += 1;
    console.log(
      `  a different match: ${JSON.stringify({ q: item.q, regex: item.regex, case: item.case, word: item.word, lines: item.lines, python: item.spans, host: got })}`,
    );
  }
}

async function caseSearches(daemonSocket: string): Promise<void> {
  const main = searchWorkspace(join(scratchDir("fsp-search-"), "one"));
  try {
    await searchWorld(
      daemonSocket,
      main,
      [...searchGetCases(), ...searchRegexCases(), ...searchPostCases(), ...replaceCases()],
      true,
    );
  } finally {
    unlockSearch(main);
  }
  await searchWorld(
    daemonSocket,
    oddSearchWorkspace(join(scratchDir("fsp-search-odd-"), "one")),
    oddSearchCases(),
  );
  await timed("search refusals", () => caseSearchRefusals(daemonSocket));
  await timed("search large bodies", () => caseSearchLarge(daemonSocket));
  await timed("search cancel", () => caseSearchCancel());
  await timed("search patterns", () => {
    caseSearchPatterns();
  });
}

// ── the write group (sprint 717): PUT /file
// ───────────────────────────────────────────────────────

/** Files of the write workspace, beside `repoWorkspace`'s (README.md, `latin.txt`, `data/pic.bin`,
 *  `src/app.py` and `src/deep/nested/util.py` are there): every encoding and mark, an empty file,
 *  one with no final newline, CRLF, an executable, a file with NUL in it and one that is not UTF-16
 *  though its mark says so. */
const WRITE_EXTRAS: Record<string, string | Buffer> = {
  "bom.txt": Buffer.concat([BOM, Buffer.from("bom é\n")]),
  "be16.txt": utf16("old be\n", true),
  "le16.txt": utf16("old le\n", false),
  "nomark16.txt": utf16("no mark\n", false, false),
  "bad16.txt": Buffer.from([0xff, 0xfe, 0x61]),
  "lone16.txt": Buffer.from([0xff, 0xfe, 0x3d, 0xd8, 0x0a, 0x00]),
  "empty.txt": "",
  "nonl.txt": "no newline",
  "crlf.txt": "a\r\nb\r\n",
  "exec.sh": "#!/bin/sh\necho hi\n",
  "nul.bin": Buffer.from([0x61, 0, 0x62]),
  "odd name é 日本 😀.txt": "odd\n",
  "src/deep/nested/keep.txt": "keep\n",
  "even.txt": "abcd",
};

/** One world: a copy of the workspace, a session on it that has had a turn (unless `record` is
 * false), and what its record holds afterwards. */
interface WriteWorld {
  name: string;
  fixture: Fixture;
  session: string;
  record: string;
}

/** Every file under `ws` outside `.git` by path: its mode and the hash of its bytes (a link by its
 * target), what a refused save must leave as it was. */
function treeOf(fixture: Fixture): Record<string, string> {
  const ws = fixture.ws;
  const out: Record<string, string> = {};
  const walk = (dir: string, rel: string): void => {
    for (const entry of fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const here = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (here === ".git") continue;
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink())
        out[here] = `-> ${fs.readlinkSync(full).replace(fixture.outside, "<outside>")}`;
      else if (entry.isDirectory()) {
        out[here] = "dir";
        walk(full, here);
      } else
        out[here] =
          `${(fs.statSync(full).mode & 0o777).toString(8)} ${hash(fs.readFileSync(full))}`;
    }
  };
  walk(ws, "");
  return out;
}

function writeWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  put(fixture.ws, WRITE_EXTRAS);
  fs.chmodSync(join(fixture.ws, "exec.sh"), 0o755);
  symlinkSync("README.md", join(fixture.ws, "link_file"));
  symlinkSync("src/made_by_link.txt", join(fixture.ws, "link_dangling"));
  symlinkSync("src", join(fixture.ws, "link_dir"));
  return fixture;
}

async function writeWorld(name: string, base: string, record = true): Promise<WriteWorld> {
  const fixture = writeWorkspace(join(base, name));
  const made = await daemonAt(local.baseUrl).post("/api/session", {
    driver: "deterministic",
    workspace: fixture.ws,
    make_repository: false,
  });
  const session = String(made.session_id);
  if (record) await daemonAt(local.baseUrl).post(`/api/session/${session}/turn`, { text: "hello" });
  return { name, fixture, session, record: String(made.record) };
}

/** A save as a case states it: the file, the body (a function of the workspace for a hash the case
 *  takes from the file), what the daemon does with it and, for a save the service host answers,
 *  whether the file is new and the name FILE_WRITTEN gives the encoding. `query` is the request's
 *  query where it is not `path=<rel>`. */
interface WriteCase {
  name: string;
  rel: string;
  body: WriteBody;
  kind: "serves" | "refuses" | "delegates";
  created?: boolean;
  encoding?: string;
  query?: string;
}
/** A body as an object (sent as JSON), as the text to send, or as a function of the workspace that
 * makes the object. */
type WriteBody = string | object;

const hashOfFile = (ws: string, rel: string): string =>
  createHash("sha256")
    .update(fs.readFileSync(join(ws, rel)))
    .digest("hex");
const asText = (body: unknown): string => (typeof body === "string" ? body : JSON.stringify(body));
/** A case's body for the workspace `ws`. */
const bodyFor = (c: WriteCase, ws: string): unknown =>
  typeof c.body === "function" ? (c.body as (dir: string) => unknown)(ws) : c.body;
const served = (
  name: string,
  rel: string,
  body: WriteCase["body"],
  created: boolean,
  encoding = "utf8",
  query?: string,
): WriteCase => ({ name, rel, body, kind: "serves", created, encoding, query });
const refused = (
  name: string,
  rel: string,
  body: WriteCase["body"],
  query?: string,
): WriteCase => ({ name, rel, body, kind: "refuses", query });
const delegated = (name: string, rel: string, body: WriteCase["body"]): WriteCase => ({
  name,
  rel,
  body,
  kind: "delegates",
});
/** A hash taken from the file as it is in the world the case runs in. */
const hashed =
  (rel: string, body: Record<string, unknown>) =>
  (ws: string): unknown => ({ ...body, base_sha256: hashOfFile(ws, rel) });

/** 652's cases and the forms the host reads as Python does. */
function writeCases(): WriteCase[] {
  const bytesOf =
    (rel: string) =>
    (ws: string): unknown => ({
      text: fs.readFileSync(join(ws, rel)).toString("latin1"),
      encoding: "latin-1",
      base_sha256: hashOfFile(ws, rel),
    });
  return [
    served(
      "overwrite with the hash it was read at",
      "README.md",
      hashed("README.md", { text: "# Changed\n" }),
      false,
    ),
    served("overwrite with no base", "src/app.py", { text: "def main():\n    return 3\n" }, false),
    served("a null base is no base", "src/app.py", { text: "x\n", base_sha256: null }, false),
    served("a new file", "src/new.py", { text: "x = 1\n" }, true),
    served("a new file in a nested folder", "src/deep/nested/new.txt", { text: "n\n" }, true),
    served(
      "a base on a new file is not read",
      "src/ignored_base.txt",
      { text: "n\n", base_sha256: "0".repeat(64) },
      true,
    ),
    served("empty text over a file", "README.md", { text: "" }, false),
    served("empty text over an empty file", "empty.txt", { text: "" }, false),
    served(
      "text with NUL, CRLF, a tab, U+2028, astral and non-Latin characters",
      "src/shapes.txt",
      { text: "a\u0000b\r\n\ttab é 日本 😀   end" },
      true,
    ),
    served("no final newline", "nonl.txt", { text: "still none" }, false),
    served(
      "CRLF kept as the text has it",
      "crlf.txt",
      hashed("crlf.txt", { text: "x\r\ny\r\n" }),
      false,
    ),
    served("view send", "src/app.py", { text: "v\n", view: "send" }, false),
    served("view empty is editor", "src/app.py", { text: "v2\n", view: "" }, false),
    served("view null is editor", "src/app.py", { text: "v3\n", view: null }, false),
    served(
      "utf-8-bom, a new file",
      "src/bom_new.txt",
      { text: "é", encoding: "utf-8-bom" },
      true,
      "utf8_bom",
    ),
    served(
      "utf-8-bom over a file with a mark",
      "bom.txt",
      hashed("bom.txt", { text: "again é\n", encoding: "utf-8-bom" }),
      false,
      "utf8_bom",
    ),
    served(
      "utf-8-bom over a file with no mark",
      "README.md",
      { text: "marked\n", encoding: "utf-8-bom" },
      false,
      "utf8_bom",
    ),
    served(
      "utf-8 over a file with a mark: the mark is a character of the old text",
      "bom.txt",
      { text: "plain\n" },
      false,
    ),
    served(
      "utf-16, a new file is little-endian with its mark",
      "src/wide.txt",
      { text: "hi 😀", encoding: "utf-16" },
      true,
      "utf16",
    ),
    served(
      "utf-16 over a big-endian file keeps its order",
      "be16.txt",
      hashed("be16.txt", { text: "new be\n", encoding: "utf-16" }),
      false,
      "utf16",
    ),
    served(
      "utf-16 over a little-endian file",
      "le16.txt",
      hashed("le16.txt", { text: "new le\n", encoding: "utf-16" }),
      false,
      "utf16",
    ),
    served(
      "utf-16 over a file with no mark reads it little-endian",
      "nomark16.txt",
      { text: "marked now\n", encoding: "utf-16" },
      false,
      "utf16",
    ),
    served(
      "utf-16 over a UTF-8 file of even length: read as UTF-16 it is other text",
      "even.txt",
      { text: "wide\n", encoding: "utf-16" },
      false,
      "utf16",
    ),
    served(
      "latin-1, a new file",
      "src/latin_new.txt",
      { text: "abc é", encoding: "latin-1" },
      true,
      "latin1",
    ),
    served(
      "latin-1 over a Latin-1 file",
      "latin.txt",
      hashed("latin.txt", { text: "café!\n", encoding: "latin-1" }),
      false,
      "latin1",
    ),
    served(
      "latin-1 writes a binary file back byte for byte",
      "data/pic.bin",
      bytesOf("data/pic.bin"),
      false,
      "bytes",
    ),
    served("latin-1 over a file with a NUL byte", "nul.bin", bytesOf("nul.bin"), false, "bytes"),
    served(
      "latin-1, a new file holding NUL",
      "src/new_nul.bin",
      { text: "a\u0000b", encoding: "latin-1" },
      true,
      "bytes",
    ),
    served(
      "a path with a dot segment",
      "./README.md",
      { text: "dot\n" },
      false,
      "utf8",
      `path=${encodeURIComponent("./README.md")}`,
    ),
    served(
      "a path with a double slash",
      "src//app.py",
      { text: "slash\n" },
      false,
      "utf8",
      `path=${encodeURIComponent("src//app.py")}`,
    ),
    served(
      "a path with a dot-dot segment",
      "src/../README.md",
      { text: "dotdot\n" },
      false,
      "utf8",
      `path=${encodeURIComponent("src/../README.md")}`,
    ),
    served(
      "a path with a trailing slash",
      "README.md/",
      { text: "trail\n" },
      false,
      "utf8",
      `path=${encodeURIComponent("README.md/")}`,
    ),
    served("a link to a file writes the file", "link_file", { text: "through the link\n" }, false),
    served(
      "a link that points at nothing writes where it points",
      "link_dangling",
      { text: "dangling\n" },
      true,
    ),
    served("a path through a link to a folder", "link_dir/app.py", { text: "via dir\n" }, false),
    served(
      "a name with a space, a quote and non-ASCII characters",
      "odd name é 日本 😀.txt",
      { text: "odd!\n" },
      false,
    ),
    served(
      "a name with a percent sign",
      "a%b.txt",
      { text: "pct\n" },
      true,
      "utf8",
      `path=${encodeURIComponent("a%b.txt")}`,
    ),
    served(
      "the first path wins",
      "README.md",
      { text: "first\n" },
      false,
      "utf8",
      `path=README.md&path=src/app.py`,
    ),
    served(
      "a file of 7 MB",
      "src/big.txt",
      { text: `${"0123456789".repeat(99_999)}x\n`.repeat(7) },
      true,
    ),
    refused("a stale hash is a 409", "README.md", { text: "a", base_sha256: "0".repeat(64) }),
    refused("a hash that is not text is a 409", "README.md", { text: "a", base_sha256: 5 }),
    refused("a Latin-1 file saved as utf-8 is a 409", "latin.txt", { text: "a" }),
    refused("a binary file saved as utf-8 is a 409", "data/pic.bin", { text: "a" }),
    refused("an odd-length UTF-16 file saved as utf-16 is a 409", "bad16.txt", {
      text: "a",
      encoding: "utf-16",
    }),
    refused("an odd-length UTF-8 file saved as utf-16 is a 409", "src/deep/nested/keep.txt", {
      text: "a",
      encoding: "utf-16",
    }),
    refused("a lone surrogate in a UTF-16 file saved as utf-16 is a 409", "lone16.txt", {
      text: "a",
      encoding: "utf-16",
    }),
    refused("a folder is a 400", "src", { text: "a" }),
    refused("a folder that does not exist is a 404", "zz/q.txt", { text: "a" }),
    refused("outside the workspace is a 400", "../q.txt", { text: "a" }),
    refused("through a link out is a 400", "link_out/q.txt", { text: "a" }),
    refused("an absolute path is a 400", "/q.txt", { text: "a" }),
    refused("a NUL in the path is a 400", "a\u0000b", { text: "a" }, "path=a%00b"),
    refused("the workspace itself is a folder", "", { text: "a" }, "path="),
    refused("no path is a folder", "", { text: "a" }, "x=1"),
    refused("a name in capitals is no path", "README.md", { text: "a" }, "PATH=README.md"),
    refused("no text", "README.md", { x: 1 }),
    refused("text that is not a string", "README.md", { text: 5 }),
    refused("an encoding outside the four", "README.md", { text: "a", encoding: "ascii" }),
    refused("an encoding that is not text", "README.md", { text: "a", encoding: 5 }),
    refused("a character latin-1 cannot hold", "src/euro.txt", { text: "€", encoding: "latin-1" }),
    refused("a lone surrogate escape in the text", "src/surrogate.txt", '{"text":"a\\ud800b"}'),
    refused("a body that is not JSON", "README.md", "not json"),
    refused("an empty body", "README.md", ""),
    refused("a body that is an array", "README.md", "[]"),
    refused("a body that is a string", "README.md", '"text"'),
    delegated("a view that is a number is its text", "src/view_number.txt", { text: "a", view: 5 }),
    delegated("a view that is true is its text", "src/view_true.txt", { text: "a", view: true }),
    delegated(
      "a number past 15 digits in the body",
      "src/big_number.txt",
      '{"text":"a","x":12345678901234567890}',
    ),
  ];
}

/** What the harness records of one ask for the record: the service host's appender, counted, and
 * the daemon's answer to each. */
interface Asked {
  session: string;
  edit: RecordEdit;
}
function countingAppender(
  socketPath: string,
  asked: Asked[],
): { appender: RecordAppender; close(): void } {
  const real = new DaemonRequests({ socketPath });
  const inner = daemonAppender(() => real);
  return {
    appender: async (session, edit) => {
      asked.push({ session, edit });
      return inner(session, edit);
    },
    close: () => real.destroy(),
  };
}

/** The window host's routing of the page's PUT, and the daemon requests it makes (the manifest
 * read, and the save when the host does not answer it). */
interface WriteSide {
  link: { port: NodePort; close(): void };
  routed: ReturnType<typeof routedDaemon>;
  asked: string[];
  reports: TraceReport[];
  edits: Asked[];
  close(): void;
}

function writeSide(daemonSocket: string): WriteSide {
  const edits: Asked[] = [];
  const reports: TraceReport[] = [];
  const counted = countingAppender(daemonSocket, edits);
  const service = new FileService({ report: (r) => reports.push(r), appender: counted.appender });
  const link = rawLink(service, 1);
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  service.attachHostLink(2, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  const asked: string[] = [];
  const counting = {
    request: (spec: Parameters<DaemonRequests["request"]>[0]) => {
      asked.push(`${spec.method ?? "GET"} ${spec.path}`);
      return real.request(spec);
    },
    openStream: real.openStream.bind(real),
  };
  return {
    link,
    routed: routedDaemon(counting, hostLink),
    asked,
    reports,
    edits,
    close: () => {
      link.close();
      channel.port1.close();
      real.destroy();
      counted.close();
    },
  };
}

const saveTarget = (session: string, rel: string, query?: string): string =>
  `/api/session/${session}/file?${query ?? `path=${encodeURIComponent(rel)}`}`;

/** The three worlds and the service host's two sides (the raw link and the window host's routing
 * share one service host and one count of asks per session). */
interface WriteTrio {
  daemon: WriteWorld;
  service: WriteWorld;
  routed: WriteWorld;
  side: WriteSide;
}

/** One case: the same save sent to the daemon, to the service host over its link, and through the
 * window host. */
async function runWriteCase(trio: WriteTrio, c: WriteCase): Promise<void> {
  const began = performance.now();
  try {
    await runWriteCaseTimed(trio, c);
  } finally {
    noteTime(currentGroup, `case ${c.name}`, began);
  }
}

async function runWriteCaseTimed(trio: WriteTrio, c: WriteCase): Promise<void> {
  const { daemon, service, routed, side } = trio;
  const label = `write, ${c.name}`;
  const text = asText(bodyFor(c, daemon.fixture.ws));
  const before = treeOf(service.fixture);
  const direct = await daemonCall(saveTarget(daemon.session, c.rel, c.query), "PUT", text);
  const reportsBefore = side.reports.length;
  const editsBefore = side.edits.length;
  const raw = await rawRead(
    side.link,
    "write",
    service.session,
    service.fixture.ws,
    c.query ?? `path=${encodeURIComponent(c.rel)}`,
    text,
  );
  const afterRaw = treeOf(service.fixture);
  side.asked.length = 0;
  const via = rawOf(
    await side.routed.request({
      path: saveTarget(routed.session, c.rel, c.query),
      method: "PUT",
      body: text,
      deadlineMs: 120_000,
    }),
  );
  const writesAtDaemon = side.asked.filter((asked) => asked.startsWith("PUT "));
  if (c.kind === "serves")
    checkWriteServed({
      label,
      c,
      direct,
      raw,
      via,
      writesAtDaemon,
      reports: side.reports.slice(reportsBefore),
      edits: side.edits.slice(editsBefore),
      trio,
      sent: text,
    });
  else
    await checkWriteDaemons({
      label,
      c,
      direct,
      raw,
      via,
      writesAtDaemon,
      trio,
      before,
      afterRaw,
      reports: side.reports.length - reportsBefore,
      edits: side.edits.length - editsBefore,
      text,
    });
  check(
    `${label}: the three workspaces hold the same files, modes and bytes afterwards, no temporary file among them`,
    JSON.stringify(treeOf(service.fixture)) === JSON.stringify(treeOf(daemon.fixture)) &&
      JSON.stringify(treeOf(routed.fixture)) === JSON.stringify(treeOf(daemon.fixture)) &&
      !Object.keys(treeOf(service.fixture)).some((name) => name.includes(".substrate-write-")),
    "",
  );
  row(
    "write",
    c.name,
    answerHashOf(direct),
    answerHashOf(c.kind === "serves" ? (raw ?? via) : via),
  );
}

interface WriteOutcome {
  label: string;
  c: WriteCase;
  direct: Raw;
  raw: Raw | null;
  via: Raw;
  writesAtDaemon: string[];
  trio: WriteTrio;
  reports: TraceReport[];
  edits: Asked[];
  sent: string;
}

/** A save the service host answers: its answer and the window host's equal the daemon's, the daemon
 *  was asked for no PUT, the record was asked once for each of the two saves with the file's new
 *  text and the view (the old text and the rest of the entry are checked against the daemon's own
 *  entry when the records are read), and the tag reported is the daemon's. */
function checkWriteServed(got: WriteOutcome): void {
  const { label, c, direct, raw, via, trio } = got;
  check(
    `${label}: the daemon answers 200`,
    direct.status === 200,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 160)}`,
  );
  check(
    `${label}: the service host's answer equals the daemon's: status, reason phrase, content type, cache control, length, every byte, the record's seq included`,
    raw !== null && sameAnswer(raw, direct),
    raw === null
      ? "refused"
      : `${raw.status} ${raw.body.toString("utf8").slice(0, 160)} against ${direct.body.toString("utf8").slice(0, 160)}`,
  );
  check(
    `${label}: the window host's answer equals the daemon's and the daemon was asked for no PUT`,
    sameAnswer(via, direct) && got.writesAtDaemon.length === 0,
    JSON.stringify(got.writesAtDaemon),
  );
  const answer = JSON.parse(direct.body.toString("utf8")) as {
    size: number;
    written: string;
    seq: number | null;
  };
  const want = {
    bytes: answer.size,
    created: c.created,
    written: answer.written,
    seq: answer.seq,
    encoding: c.encoding,
  };
  const tagged =
    got.reports.length === 2 &&
    got.reports.every(
      (r) =>
        r.name === Signal.FILE_WRITTEN &&
        JSON.stringify({ ...r.payload, session_id: undefined }) ===
          JSON.stringify({ ...want, session_id: undefined }),
    );
  check(
    `${label}: the tag reported is the daemon's (FILE_WRITTEN ${JSON.stringify(want)}), once for each of the two saves`,
    tagged,
    JSON.stringify(got.reports.map((r) => r.payload)),
  );
  const text = (JSON.parse(got.sent) as { text: string }).text;
  const asks = (world: WriteWorld): RecordEdit[] =>
    got.edits.filter((edit) => edit.session === world.session).map((edit) => edit.edit);
  const right = (world: WriteWorld): boolean =>
    asks(world).length === 1 &&
    asks(world)[0].new_text === text &&
    asks(world)[0].view === viewOf(c);
  check(
    `${label}: each save asked the record once, with the file's new text and the view`,
    right(trio.service) && right(trio.routed),
    JSON.stringify(
      [trio.service, trio.routed].map((world) => asks(world).map((edit) => edit.view)),
    ),
  );
}

/** The view a case's body names: `editor` for none, an empty one or null. */
function viewOf(c: WriteCase): string {
  const body =
    typeof c.body === "object" && !Array.isArray(c.body) ? (c.body as { view?: unknown }) : {};
  return typeof body.view === "string" && body.view !== "" ? body.view : "editor";
}

interface WriteRefused {
  label: string;
  c: WriteCase;
  direct: Raw;
  raw: Raw | null;
  via: Raw;
  writesAtDaemon: string[];
  trio: WriteTrio;
  before: Record<string, string>;
  afterRaw: Record<string, string>;
  reports: number;
  edits: number;
  text: string;
}

/** A save the daemon answers: it refuses it (`refuses`) or answers 200 (`delegates`); the service
 *  host does not answer, writes nothing, asks nothing of the record and reports nothing, and the
 *  window host's answer is the daemon's with its text and status, the daemon asked once for the
 *  PUT. */
async function checkWriteDaemons(got: WriteRefused): Promise<void> {
  const { label, c, direct, raw, via } = got;
  const said =
    c.kind === "refuses" ? [400, 404, 409].includes(direct.status) : direct.status === 200;
  check(
    `${label}: the daemon ${c.kind === "refuses" ? "refuses it with 400, 404 or 409" : "answers it with 200"}`,
    said,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 160)}`,
  );
  check(
    `${label}: the service host does not answer it and writes nothing, asks nothing of the record and reports no tag; the window host's answer is the daemon's, text and status included, and the daemon was asked once for the PUT`,
    raw === null &&
      JSON.stringify(got.afterRaw) === JSON.stringify(got.before) &&
      got.reports === 0 &&
      got.edits === 0 &&
      sameAnswer(via, direct) &&
      got.writesAtDaemon.length === 1,
    `raw ${raw === null ? "refused" : "answered"}; ${got.reports} tag(s); ${got.edits} ask(s); PUTs at the daemon ${JSON.stringify(got.writesAtDaemon)}`,
  );
  if (c.kind === "delegates")
    // the service world follows the daemon's own write
    await daemonCall(saveTarget(got.trio.service.session, c.rel, c.query), "PUT", got.text);
}

// The record: the FileWritten entries each world's record holds, from the kernel's own reader.

const PYTHON_RECORD = [
  "import json, sys",
  "from substrate_boundary import read_record",
  "print(json.dumps([{'seq': e['seq'], 'payload': e['payload']} for e in read_record(sys.argv[1]) if e['kind'] == 'FileWritten']))",
].join("\n");

function recordEdits(world: WriteWorld): string {
  const done = spawnSync(
    "uv",
    ["run", "--project", "../substrate", "python", "-c", PYTHON_RECORD, world.record],
    { cwd: join(__dirname, ".."), encoding: "utf8", maxBuffer: 1 << 30 },
  );
  if (done.status !== 0) throw new Error(`the record reader failed: ${done.stderr.slice(-400)}`);
  return done.stdout.trim().split("\n").pop() ?? "[]";
}

async function newTrio(daemonSocket: string, tag: string, record = true): Promise<WriteTrio> {
  const base = scratchDir(`fsp-write-${tag}-`);
  const [daemon, service, routed] = [
    await writeWorld("daemon", base, record),
    await writeWorld("service", base, record),
    await writeWorld("routed", base, record),
  ];
  return { daemon, service, routed, side: writeSide(daemonSocket) };
}

/** The cases against three worlds with a record at rest, then the same record check at the end. */
async function caseWrites(daemonSocket: string): Promise<void> {
  const trio = await timed("write worlds built", () => newTrio(daemonSocket, "main"));
  for (const c of writeCases()) await runWriteCase(trio, c);
  const [fromDaemon, fromService, fromRouted] = [
    recordEdits(trio.daemon),
    recordEdits(trio.service),
    recordEdits(trio.routed),
  ];
  const entries = JSON.parse(fromDaemon) as unknown[];
  check(
    `write, the records: the daemon's holds ${entries.length} FileWritten entries, the service host's and the window host's hold the same, seq and payload`,
    entries.length >= 40 && fromService === fromDaemon && fromRouted === fromDaemon,
    `${fromDaemon.length} / ${fromService.length} / ${fromRouted.length} bytes`,
  );
  row(
    "write",
    "the FileWritten entries each record holds",
    hash(fromDaemon),
    hash(fromService === fromRouted ? fromService : "different"),
  );
  trio.side.close();
}

/** A session with no record: the file is written all the same, `off_record` with no seq, in all
 * three. */
async function caseWriteOffRecord(daemonSocket: string): Promise<void> {
  const trio = await newTrio(daemonSocket, "off", false);
  const cases = [
    served("off the record: a new file", "src/off.txt", { text: "off\n" }, true),
    served("off the record: an overwrite", "README.md", { text: "off too\n" }, false),
  ];
  for (const c of cases) await runWriteCase(trio, c);
  const answers = trio.side.reports
    .filter((r) => r.name === Signal.FILE_WRITTEN)
    .map((r) => (r.name === Signal.FILE_WRITTEN ? [r.payload.written, r.payload.seq] : null));
  check(
    "write, off the record: every save is off_record with no seq, and no entry is on any record",
    answers.length === 4 &&
      answers.every((a) => a?.[0] === FileWrittenWritten.OFF_RECORD && a[1] === null) &&
      [trio.daemon, trio.service, trio.routed].every((world) => recordEdits(world) === "[]"),
    JSON.stringify(answers),
  );
  trio.side.close();
}

/** Sessions and workspaces the daemon cannot serve: the window host asks the daemon, and the answer
 * is the daemon's, byte for byte. */
async function caseWriteRefusals(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-write-gone-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const side = writeSide(daemonSocket);
  for (const [what, id] of [
    ["a session the daemon does not know", "s_nope"],
    ["a workspace that is gone", sid],
  ] as const) {
    const target = `/api/session/${id}/file?path=a.txt`;
    const direct = await daemonCall(target, "PUT", '{"text":"b"}');
    side.asked.length = 0;
    const via = rawOf(
      await side.routed.request({
        path: target,
        method: "PUT",
        body: '{"text":"b"}',
        deadlineMs: 30_000,
      }),
    );
    check(
      `write, ${what}: the daemon's 404 and its text, through the window host, which asked the daemon for the PUT`,
      direct.status === 404 && sameAnswer(via, direct) && side.asked.includes(`PUT ${target}`),
      `${direct.status} ${direct.body.toString("utf8")}`,
    );
    row("write", `refusal: ${what}`, answerHashOf(direct), answerHashOf(via));
  }
  check(
    "write, refused sessions: the record was asked nothing",
    side.edits.length === 0 && side.reports.length === 0,
  );
  side.close();
}

/** The window host's table: PUT /file is the service host's, nothing else of that path is. */
function checkWriteRouting(): void {
  const put = movedRequest("PUT", "/api/session/s_a1/file?path=a.txt", '{"text":"x"}');
  const read = movedRequest("GET", "/api/session/s_a1/file?path=a.txt");
  check(
    "write routing: PUT /file is route write with its query and its body; GET /file is still the read",
    [
      put?.route === "write",
      put?.query === "path=a.txt",
      put?.body === '{"text":"x"}',
      read?.route === "file",
    ].every(Boolean),
  );
  check(
    "write routing: a PUT with no body carries an empty one",
    movedRequest("PUT", "/api/session/s_a1/file?path=a")?.body === "",
  );
  const daemons = [
    movedRequest("PUT", "/api/session/s_a1/file?path=a", new Uint8Array(2)),
    movedRequest("POST", "/api/session/s_a1/file", "{}"),
    movedRequest("PUT", "/api/session/s_a1/files", "{}"),
    movedRequest("PUT", "/api/session/s%5Fa1/file", "{}"),
    movedRequest("DELETE", "/api/session/s_a1/file"),
  ];
  check(
    "write routing: a PUT of bytes, a POST to /file, a PUT to /files, a PUT with a percent escape in its path and a DELETE are the daemon's",
    daemons.every((moved) => moved === null),
  );
}

// What the host cannot finish. The record is a stand-in here, so each failure is the one named; the
// host's folder is a scratch one.

interface Scratch {
  ws: string;
  file: string;
  folder: string;
}
function scratchWorkspace(tag: string): Scratch {
  const ws = fs.realpathSync(scratchDir(`fsp-write-${tag}-`));
  writeFileSync(join(ws, "a.txt"), "old\n");
  return { ws, file: join(ws, "a.txt"), folder: ws };
}
const saveOf = (text: string, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ text, ...extra });
const temporaries = (ws: string): string[] =>
  fs.readdirSync(ws).filter((name) => name.startsWith(".substrate-write-"));
const appended =
  (
    written: FileWrittenWritten = FileWrittenWritten.AT_REST,
    seq: number | null = 7,
  ): RecordAppender =>
  () =>
    Promise.resolve<RecordAppend>({ kind: "appended", written, seq });
const noSignal = (): AbortSignal => new AbortController().signal;

/** The record is busy: the daemon's 503 is the answer as it gave it, and the file is as it was. */
async function caseWriteBusy(): Promise<void> {
  const place = scratchWorkspace("record-busy");
  const refusal: RecordAppend = {
    kind: "answered",
    status: 503,
    statusText: "Service Unavailable",
    body: '{"error":"the record was busy, so the file is unchanged: x"}',
  };
  const busy = await writeInWorkspace(
    place.ws,
    "a.txt",
    saveOf("new\n"),
    "s_x",
    () => Promise.resolve(refusal),
    noSignal(),
  );
  check(
    "write failure, the record is busy: the daemon's 503 and its text are the answer as given, no tag, the file untouched and no temporary file left",
    busy?.status === 503 &&
      busy.statusText === "Service Unavailable" &&
      busy.body === '{"error":"the record was busy, so the file is unchanged: x"}' &&
      busy.report === null &&
      fs.readFileSync(place.file, "utf8") === "old\n" &&
      temporaries(place.ws).length === 0,
  );
}

/** The record does not answer, or the ask throws: nothing is answered, the daemon is to be asked,
 * the file is as it was. */
async function caseWriteSilent(): Promise<void> {
  const place = scratchWorkspace("record-silent");
  const silent = await writeInWorkspace(
    place.ws,
    "a.txt",
    saveOf("new\n"),
    "s_x",
    () => Promise.resolve<RecordAppend>({ kind: "unknown" }),
    noSignal(),
  );
  const thrown = await writeInWorkspace(
    place.ws,
    "a.txt",
    saveOf("new\n"),
    "s_x",
    () => Promise.reject(new Error("the socket broke")),
    noSignal(),
  );
  check(
    "write failure, the record does not answer (or the ask throws): the host answers nothing, the daemon is to be asked, the file is untouched and no temporary file is left",
    silent === null &&
      thrown === null &&
      fs.readFileSync(place.file, "utf8") === "old\n" &&
      temporaries(place.ws).length === 0,
  );
}

/** A cancel that arrives before the record is asked stops the write and removes the temporary file.
 */
async function caseWriteCancelBefore(): Promise<void> {
  const place = scratchWorkspace("cancel-before");
  const stopped = new AbortController();
  stopped.abort();
  const asks: string[] = [];
  const answer = await writeInWorkspace(
    place.ws,
    "a.txt",
    saveOf("new\n"),
    "s_x",
    (session) => {
      asks.push(session);
      return appended()(session, { path: "a.txt", old_text: null, new_text: "", view: "editor" });
    },
    stopped.signal,
  );
  check(
    "write failure, a cancel before the record is asked: nothing is answered, the record is not asked, the file is untouched and the temporary file is removed",
    answer === null &&
      asks.length === 0 &&
      fs.readFileSync(place.file, "utf8") === "old\n" &&
      temporaries(place.ws).length === 0,
  );
}

/** The host's own handling of a record that fails to answer as it should, a cancel, and a rename
 * that fails: each leaves the file whole or as it was. */
async function caseWriteFailures(): Promise<void> {
  await caseWriteBusy();
  await caseWriteSilent();
  await caseWriteCancelBefore();
  await caseWriteRenameFails();
  await caseWriteCancelAfter();
}

/** The record has the edit and the temporary file is gone before the rename: a 500 with the code,
 * nothing left behind, the file as it was. */
async function caseWriteRenameFails(): Promise<void> {
  const d = scratchWorkspace("rename");
  const gone: RecordAppender = () => {
    for (const name of temporaries(d.ws)) unlinkSync(join(d.ws, name));
    return Promise.resolve<RecordAppend>({
      kind: "appended",
      written: FileWrittenWritten.AT_REST,
      seq: 3,
    });
  };
  const failed = await writeInWorkspace(d.ws, "a.txt", saveOf("new\n"), "s_x", gone, noSignal());
  const body = JSON.parse(failed?.body ?? "{}") as { error?: string };
  check(
    "write failure, the rename fails after the edit is on the record: a 500 naming the code, no tag, the file as it was, no temporary file left",
    failed?.status === 500 &&
      failed.report === null &&
      body.error?.endsWith("ENOENT") === true &&
      fs.readFileSync(d.file, "utf8") === "old\n" &&
      temporaries(d.ws).length === 0,
    JSON.stringify(failed),
  );
}

/** A cancel that arrives once the record has been asked does not stop the write: the file is whole,
 * the tag is reported, nothing is answered. */
async function caseWriteCancelAfter(): Promise<void> {
  const e = scratchWorkspace("cancel-after");
  const reports: TraceReport[] = [];
  const slow: RecordAppender = async () => {
    await sleep(300);
    return { kind: "appended", written: FileWrittenWritten.AT_REST, seq: 9 } satisfies RecordAppend;
  };
  const service = new FileService({ report: (r) => reports.push(r), appender: slow });
  const link = rawLink(service, 1);
  const heard: string[] = [];
  const id = "cancel-write";
  link.port.on("message", (m: { id?: string; ev?: string }) => {
    if (m.id === id) heard.push(String(m.ev));
  });
  link.port.postMessage({
    op: "read",
    id,
    route: "write",
    session: "s_x",
    root: e.ws,
    query: "path=a.txt",
    body: saveOf("written\n"),
  });
  await sleep(100);
  link.port.postMessage({ op: "cancel", id });
  await sleep(700);
  const tags = reports.filter((r) => r.name === Signal.FILE_WRITTEN);
  check(
    "write failure, a cancel after the record is asked: the file is written whole, the tag is reported once, nothing is answered, no temporary file is left",
    fs.readFileSync(e.file, "utf8") === "written\n" &&
      tags.length === 1 &&
      heard.length === 0 &&
      temporaries(e.ws).length === 0,
    `${JSON.stringify(heard)} ${tags.length} tag(s)`,
  );
  link.close();
}

async function caseWriteGroup(daemonSocket: string): Promise<void> {
  checkWriteRouting();
  await timed("write cases", () => caseWrites(daemonSocket));
  await timed("write off the record", () => caseWriteOffRecord(daemonSocket));
  await timed("write refusals", () => caseWriteRefusals(daemonSocket));
  await timed("write failures", () => caseWriteFailures());
}

async function watchCases(socketPath: string): Promise<void> {
  await timed("watch changes", () => caseChanges(socketPath));
  await timed("watch odd tree", () => caseOddTree());
  await timed("watch refusals", () => caseRefusals(socketPath));
  await timed("watch sharing", () => caseSharing());
  await timed("watch links", () => caseLinks(socketPath));
  await timed("watch cap (20,001 files)", () => caseCap());
  await timed("watch ping (15 s)", () => casePing());
  await timed("watch floor", () => caseFloor());
}

/** FILE_PARITY_ONLY=watch runs the watch group alone, =reads the read group alone, =listing the
 * listing group alone, =diff the diff group alone and =search the search group alone, =write the
 * write group alone (the watch's cases take about two minutes, the 15 s ping among them). */
async function runGroup(name: string, run: () => Promise<void>): Promise<void> {
  currentGroup = name;
  const began = performance.now();
  try {
    await run();
  } finally {
    noteTime(name, "(group)", began);
  }
}

async function runGroups(only: string | undefined, socketPath: string): Promise<void> {
  const groups: Array<[string, () => Promise<void>]> = [
    ["watch", () => watchCases(socketPath)],
    ["reads", () => caseReads(socketPath)],
    ["listing", () => caseListings(socketPath)],
    ["diff", () => caseDiffs(socketPath)],
    ["search", () => caseSearches(socketPath)],
    ["write", () => caseWriteGroup(socketPath)],
  ];
  for (const [name, run] of groups)
    if (only === undefined || only === name) await runGroup(name, run);
}

async function main(): Promise<number> {
  checkIgnored();
  delete process.env.SUBSTRATE_DAEMON_SOCK;
  const socketPath = daemonSocketPath({ SUBSTRATE_HOME: local.substrateHome });
  if (socketPath.length >= SOCKET_PATH_LIMIT)
    throw new Error(
      `the daemon's socket path is ${socketPath.length} bytes; a Unix socket allows ${SOCKET_PATH_LIMIT - 1}: ${socketPath}`,
    );
  try {
    await local.start();
    await runGroups(process.env.FILE_PARITY_ONLY, socketPath);
  } finally {
    await local.stop();
  }
  console.log("\nparity table: route | case | daemon answer hash | service host answer hash");
  for (const r of table)
    console.log(
      `${r.daemon === r.service ? "equal  " : "DIFFER "} ${r.route} | ${r.case} | ${r.daemon} | ${r.service}`,
    );
  for (const r of table)
    if (r.daemon !== r.service) {
      failures += 1;
      console.log(`FAIL  hashes differ: ${r.route} ${r.case}`);
    }
  printTimings();
  console.log(
    failures === 0 ? "file_service_parity: ok" : `file_service_parity: ${failures} check(s) FAILED`,
  );
  return failures === 0 ? 0 : 1;
}

main()
  .then((code) => exitAfterFlush(code))
  .catch((err: unknown) => {
    console.error(
      `file_service_parity: FAIL (no verdict) — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
    );
    exitAfterFlush(2);
  });
