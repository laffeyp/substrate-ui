// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/files.ts
// The service host's file service: what a window host asks for over its link, and its answer.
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

import { realpath, stat } from "node:fs/promises";
import * as path from "node:path";
import { Signal } from "../signals.gen";
import { readDiff, type DiffReport } from "./git";
import { LINES_MAX, LineIndexes, readLines, type LinesReadReport } from "./lines";
import { findNames, listAll, listFolder, type ListingReport } from "./listing";
import { BYTES_MAX, readBytes, readWhole, type FileReadReport } from "./read";
import type { SearchReport, SearchRunner } from "./search_job";
import { searchWorkers } from "./search_worker_pool";
import {
  WATCH_HEAD,
  Watchers,
  readyFrame,
  type Subscriber,
  type WatchOptions,
  type WatchReport,
  type WatchStats,
  type Watcher,
} from "./watch";
import { daemonAppender, writeInWorkspace, type RecordAppender, type WriteReport } from "./write";

export { PING_FRAME, type WatchFn } from "./watch";

export interface LinkPort {
  on(event: "message", listener: (ev: { data: unknown }) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  postMessage(message: unknown): void;
  start(): void;
  close(): void;
}

export type TraceReport = { window: number } & (WatchReport | ReadReport);

export type ReadRoute =
  "file" | "lines" | "bytes" | "files" | "list" | "find" | "diff" | "search" | "replace" | "write";

export type ReadReport =
  FileReadReport | LinesReadReport | ListingReport | DiffReport | SearchReport | WriteReport;

export interface ReadSuccess {
  body: string;
  report: ReadReport | null;
  status?: number;
  statusText?: string;
}

export function queryValues(search: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(search))
    if (value !== "" && !values.has(key)) values.set(key, value);
  return values;
}

function wholeNumber(text: string | undefined, fallback: number): number | null {
  if (text === undefined) return fallback;
  return /^[+-]?[0-9]{1,15}$/.test(text) ? Number(text) : null;
}

export interface FileServiceOptions extends WatchOptions {
  report?: (message: TraceReport) => void;
  searchRunner?: SearchRunner;
  appender?: RecordAppender;
}

interface WatchMessage {
  op: "watch";
  id: string;
  session: string;
  root: string;
}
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

export const readHead = (bodyBytes: number): Array<[string, string]> => [
  ["content-type", "application/json"],
  ["content-length", String(bodyBytes)],
  ["cache-control", "no-store, no-cache, must-revalidate, max-age=0"],
];

export class FileService {
  readonly lineIndexes = new LineIndexes();
  private readonly report: (message: TraceReport) => void;
  private readonly watchers: Watchers;
  private readonly searchRunner: SearchRunner;
  private readonly appender: RecordAppender;

  constructor(options: FileServiceOptions = {}) {
    this.report = options.report ?? (() => undefined);
    this.watchers = new Watchers(options, this.report);
    this.searchRunner = options.searchRunner ?? searchWorkers.run;
    this.appender = options.appender ?? daemonAppender();
  }

  stats(): WatchStats {
    return this.watchers.stats();
  }

  private async folder(root: string): Promise<string | null> {
    if (!path.isAbsolute(root)) return null;
    try {
      const real = await realpath(root);
      return (await stat(real)).isDirectory() ? real : null;
    } catch {
      return null;
    }
  }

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
    list: (base, query, session) => listAll(base, session, query.get("dir") ?? ""),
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

  attachHostLink(window: number, port: LinkPort): void {
    const streams = new Map<string, Subscriber | "opening">();
    const reads = new Map<string, AbortController>();
    const post = (message: unknown): void => {
      try {
        port.postMessage(message);
      } catch {}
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
      if (held && held !== "opening") this.watchers.closeSubscriber(held);
    };
    const answerRead = async (m: ReadMessage): Promise<void> => {
      const abort = new AbortController();
      reads.set(m.id, abort);
      const done = await this.read(m, abort.signal);
      if (done?.report) this.report({ window, ...done.report });
      if (!reads.delete(m.id)) return;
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
        watcher = await this.watchers.watcherFor(real);
      } catch (err) {
        if (streams.delete(m.id))
          post({
            id: m.id,
            ev: "refused",
            reason: err instanceof Error ? err.message : "the watch did not start",
          });
        return;
      }
      if (streams.get(m.id) !== "opening") return;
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
          this.watchers.arm(sub);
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
}
