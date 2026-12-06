// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/files.ts
// Sprint 712 (connection refactor, stage 5): the file service in the service host. The first route group is the watch.
//
// A window host asks for a workspace's watch over its link to this host (main makes one MessageChannelMain per window, sprint 712).
// The host answers with the bytes of the Server-Sent-Events body `server.py` `_session_files_watch` writes, so the window host reads
// them with the parser it reads the daemon's stream with, and the page's `EventSource` cannot tell the two apart:
//   event: ready\ndata: {"files":N,"truncated":B}\n\n     once, first: the file count of the first snapshot and whether the walk stopped at the cap
//   data: {"changes":[{"path":P,"change":C}, ...]}\n\n    each time the workspace changed: C is created, modified or deleted; sorted by path
//   : ping\n\n                                            after 15 s with nothing written
//
// One `fs.watch` per workspace, shared by every window that watches it. Node 24.22.0's `fs.watch` takes `recursive: true` on macOS
// (FSEvents for a directory; the Node `fs` documentation, "Availability", and its history: Linux added in v19.1.0). It reports a name,
// not what happened to it, so an event only says a walk is due: the walk is the daemon's (`_workspace_snapshot`: each file's
// modified nanoseconds and size, links listed as files and not followed, `.git` folders and `.substrate-write-*` files left out, cut
// at 20,000 files), and a subscriber's changes are the difference between its last snapshot and the new one (`_workspace_changes`). The
// daemon found changes by walking every 0.5 s whether or not anything moved; here a walk follows an event, `SETTLE_MS` after the first of
// a burst. Events read by the ignore rules of the daemon's walk (a path under `.git`, a `.substrate-write-*` name) start no walk.
//
// What the host does not do yet: it answers a workspace only by the absolute path the window host names. A session the daemon does not know,
// a session with no workspace and a workspace that is not a folder are the daemon's answers (they carry its refusal text and its trace); the
// host answers `refused` and the window host asks the daemon, which still routes the watch until stage 9.
//
// The host's trace: FILES_WATCH_OPENED when a subscriber's ready is sent, FILES_WATCH_CLOSED when it ends, as the daemon wrote them. The
// host cannot write the trace (main does, until stage 8), so it reports each to main, which writes it (`report`).

import * as fs from "node:fs";
import { lstat, readdir, realpath, stat } from "node:fs/promises";
import * as path from "node:path";
import { Signal, type SignalPayloads } from "../signals.gen";

/** `server.py` WATCH_MAX_FILES: a walk stops at this many files and says so. */
export const WATCH_MAX_FILES = 20_000;
/** `server.py` `_session_files_watch`: a comment after this long with nothing written keeps the stream open. */
export const WATCH_PING_MS = 15_000;
/** The floor under FSEvents: a walk at least this often, the daemon's own poll (`server.py` `WATCH_POLL_S = 0.5`). FSEvents can coalesce or drop
 *  events (Apple's File System Events guide: `kFSEventStreamEventFlagMustScanSubDirs`), so an event starts a walk at once and this timer
 *  catches what no event announced; the watch never sees less than the daemon's poll did. */
export const WATCH_FLOOR_MS = 500;
/** `server.py` WRITE_TEMP_PREFIX: the server's own temporary files, which the walk leaves out. */
export const WRITE_TEMP_PREFIX = ".substrate-write-";
/** How long after the first event of a burst the walk starts, so a rename and the writes around it are one walk. The daemon's own
 *  poll was 500 ms (`WATCH_POLL_S`); a change is reported at most this long plus the walk after it lands. */
export const SETTLE_MS = 50;

/** What the host uses of a link's port: Electron's `MessagePortMain` has all of it. */
export interface LinkPort {
  on(event: "message", listener: (ev: { data: unknown }) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  postMessage(message: unknown): void;
  start(): void;
  close(): void;
}

/** What the host tells main to write: a trace tag of the watch, for the window whose subscriber it was. */
export type TraceReport =
  | { window: number; name: Signal.FILES_WATCH_OPENED; payload: SignalPayloads[Signal.FILES_WATCH_OPENED] }
  | { window: number; name: Signal.FILES_WATCH_CLOSED; payload: SignalPayloads[Signal.FILES_WATCH_CLOSED] };

/** The head of the answer a window host reconstructs: `server.py` `_begin_stream` less `Connection`, which is the socket's. */
export const WATCH_HEAD: ReadonlyArray<readonly [string, string]> = [
  ["content-type", "text/event-stream"],
  ["cache-control", "no-cache"],
  ["x-accel-buffering", "no"],
];

// ── the walk ──────────────────────────────────────────────────────────────────────────────────────

/** Each file's path (relative, "/"-separated) with its modified nanoseconds and size, as `_workspace_snapshot` keys them. */
export type Snapshot = Map<string, string>;

/** Python orders strings by code point, which is UTF-8 byte order; JavaScript's default is by UTF-16 code unit. */
const byCodePoint = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b));

/** A directory's entries as `os.walk` splits them: the names it lists as files (every link, and every non-folder), and the folders it
 *  descends into (not a link, not `.git`). A link that is named `.git` and points at a folder is left out whole, as `os.walk` listed it
 *  among the folders and the daemon dropped it from there. */
async function sortEntries(dir: string, entries: fs.Dirent[]): Promise<{ files: string[]; folders: string[] }> {
  const files: string[] = [];
  const folders: string[] = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      if (entry.name === ".git" && (await stat(path.join(dir, entry.name)).then((s) => s.isDirectory(), () => false))) continue;
      files.push(entry.name);
    } else if (entry.isDirectory()) {
      if (entry.name !== ".git") folders.push(entry.name);
    } else files.push(entry.name);
  }
  return { files: files.sort(byCodePoint), folders: folders.sort(byCodePoint) };
}

/** `_workspace_snapshot`: each file under `base` (a resolved folder) in the daemon's walk order, and whether the walk stopped at `maxFiles`. */
export async function takeSnapshot(base: string, maxFiles: number = WATCH_MAX_FILES): Promise<{ files: Snapshot; truncated: boolean }> {
  const files: Snapshot = new Map();
  /** Walks one folder, files first, then its folders in order; true when the cap stopped the walk. */
  const visit = async (dir: string, rel: string): Promise<boolean> => {
    let entries: fs.Dirent[];
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return false; } // `os.walk` skips a folder it cannot read
    const { files: names, folders } = await sortEntries(dir, entries);
    const kept = names.filter((name) => !name.startsWith(WRITE_TEMP_PREFIX));
    const stats = await Promise.all(kept.map((name) => lstat(path.join(dir, name), { bigint: true }).catch(() => null)));
    for (const [index, name] of kept.entries()) {
      const st = stats[index];
      if (!st) continue;
      files.set(rel === "" ? name : `${rel}/${name}`, `${st.mtimeNs}:${st.size}`);
      if (files.size >= maxFiles) return true;
    }
    for (const folder of folders) {
      if (await visit(path.join(dir, folder), rel === "" ? folder : `${rel}/${folder}`)) return true;
    }
    return false;
  };
  const truncated = await visit(base, "");
  return { files, truncated };
}

export interface Change { path: string; change: "created" | "modified" | "deleted" }

/** `_workspace_changes`: created, modified (time or size) and deleted between two snapshots, sorted by path, then change. */
export function snapshotChanges(before: Snapshot, after: Snapshot): Change[] {
  const out: Change[] = [];
  for (const [file, stamp] of after) {
    const was = before.get(file);
    if (was === undefined) out.push({ path: file, change: "created" });
    else if (was !== stamp) out.push({ path: file, change: "modified" });
  }
  for (const file of before.keys()) if (!after.has(file)) out.push({ path: file, change: "deleted" });
  return out.sort((a, b) => byCodePoint(a.path, b.path) || byCodePoint(a.change, b.change));
}

// ── the stream's bytes ────────────────────────────────────────────────────────────────────────────

/** The ready event, as `msgspec.json.encode` writes `{"files": n, "truncated": b}` (no spaces). */
export const readyFrame = (files: number, truncated: boolean): string => `event: ready\ndata: ${JSON.stringify({ files, truncated })}\n\n`;
/** A change event. */
export const changesFrame = (changes: Change[]): string => `data: ${JSON.stringify({ changes })}\n\n`;
export const PING_FRAME = ": ping\n\n";

// ── the shared watch ──────────────────────────────────────────────────────────────────────────────

/** `fs.watch` as the service uses it. A test passes a counting one. */
export type WatchFn = (root: string, options: { recursive: true; persistent: false }, listener: (event: string, name: string | null) => void) => fs.FSWatcher;

/** An event under `.git`, or one that names a `.substrate-write-*` entry, is one the walk leaves out. A last component named `.git` is a
 *  file or folder the walk decides about (a `.git` file is listed; a `.git` folder is not), so it is not filtered here. */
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
  /** What this subscriber has been told of the workspace: the next change event is the difference from it. */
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

  constructor(readonly root: string, private readonly service: FileService) {}

  /** Starts the `fs.watch`, then walks once: an event during the first walk marks it dirty and a second walk follows. */
  async open(): Promise<void> {
    this.fsw = this.service.watchFn(this.root, { recursive: true, persistent: false }, (_event, name) => {
      if (ignoredEvent(name)) return;
      this.dirty = true;
      this.schedule();
    });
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
    if (!this.dead) this.floor = setInterval(() => { this.dirty = true; this.schedule(); }, this.service.floorMs);
  }

  private schedule(): void {
    if (this.timer || this.walking || this.dead) return;
    this.timer = setTimeout(() => { this.timer = null; void this.walk(); }, this.service.settleMs);
  }

  /** One walk: every subscriber is told what changed since it last was. */
  private async walk(): Promise<void> {
    if (this.dead || this.walking) return;
    this.walking = true;
    this.dirty = false;
    let next: { files: Snapshot; truncated: boolean };
    try { next = await takeSnapshot(this.root, this.service.maxFiles); } catch { this.walking = false; this.die("the walk failed"); return; }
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

  /** The watch cannot go on: every subscriber's stream ends, and the page's `EventSource` reconnects. */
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
    if (this.fsw) { this.fsw.close(); this.service.fsWatchClosed += 1; }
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
}

/** What the service has done: watches held now, `fs.watch` calls opened and closed, subscribers, walks. */
export interface FileServiceStats { watchers: number; subscribers: number; fsWatchOpened: number; fsWatchClosed: number; walks: number }

/** The messages a window host sends over its link. */
interface WatchMessage { op: "watch"; id: string; session: string; root: string }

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
  private readonly report: (message: TraceReport) => void;
  private readonly pingMs: number;
  /** The workspaces being opened, so two requests for one folder at once share one watcher. */
  private readonly opening = new Map<string, Promise<Watcher>>();

  constructor(options: FileServiceOptions = {}) {
    this.watchFn = options.watch ?? ((root, opts, listener) => fs.watch(root, opts, listener));
    this.report = options.report ?? (() => undefined);
    this.pingMs = options.pingMs ?? WATCH_PING_MS;
    this.floorMs = options.floorMs ?? WATCH_FLOOR_MS;
    this.settleMs = options.settleMs ?? SETTLE_MS;
    this.maxFiles = options.maxFiles ?? WATCH_MAX_FILES;
  }

  stats(): FileServiceStats {
    let subscribers = 0;
    for (const watcher of this.watchers.values()) subscribers += watcher.subscribers.size;
    return { watchers: this.watchers.size, subscribers, fsWatchOpened: this.fsWatchOpened, fsWatchClosed: this.fsWatchClosed, walks: this.walks };
  }

  /** The folder `root` names, resolved, or null when it is not an absolute path to a folder. */
  private async folder(root: string): Promise<string | null> {
    if (!path.isAbsolute(root)) return null;
    try {
      const real = await realpath(root);
      return (await stat(real)).isDirectory() ? real : null;
    } catch { return null; }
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
    try { return await made; } finally { this.opening.delete(real); }
  }

  /** One window's link: answers `ping` and serves `watch` and `cancel`. A link that closes ends every watch its window holds. */
  attachHostLink(window: number, port: LinkPort): void {
    const streams = new Map<string, Subscriber | "opening">();
    const post = (message: unknown): void => { try { port.postMessage(message); } catch { /* the port closed */ } };
    const bytes = (text: string): ArrayBuffer => {
      const buf = Buffer.from(text);
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    };
    const cancel = (id: string): void => {
      const held = streams.get(id);
      streams.delete(id);
      if (held && held !== "opening") this.closeSubscriber(held);
    };
    const watch = async (m: WatchMessage): Promise<void> => {
      streams.set(m.id, "opening");
      const real = await this.folder(m.root);
      if (real === null) { if (streams.delete(m.id)) post({ id: m.id, ev: "refused", reason: "not a folder" }); return; }
      let watcher: Watcher;
      try { watcher = await this.watcherFor(real); } catch (err) {
        if (streams.delete(m.id)) post({ id: m.id, ev: "refused", reason: err instanceof Error ? err.message : "the watch did not start" });
        return;
      }
      if (streams.get(m.id) !== "opening") return; // cancelled while it opened
      const sub: Subscriber = {
        watcher, session: m.session, window, before: watcher.snapshot, sent: 0, lastWrite: Date.now(), ping: null, closed: false,
        send: (text) => { sub.lastWrite = Date.now(); this.arm(sub); post({ id: m.id, ev: "bytes", bytes: bytes(text) }); },
        end: (why) => { streams.delete(m.id); post({ id: m.id, ev: "end", reason: why }); },
      };
      streams.set(m.id, sub);
      watcher.subscribers.add(sub);
      post({ id: m.id, ev: "open", head: { status: 200, headers: WATCH_HEAD } });
      this.report({ window, name: Signal.FILES_WATCH_OPENED, payload: { session_id: m.session, files: watcher.snapshot.size, truncated: watcher.truncated } });
      sub.send(readyFrame(watcher.snapshot.size, watcher.truncated));
    };
    port.on("message", (ev) => {
      const m = ev.data as { op?: unknown; id?: unknown; t?: unknown; session?: unknown; root?: unknown } | null;
      if (!m || typeof m.id !== "string") return;
      if (m.op === "ping") post({ id: m.id, ev: "pong", t: m.t, pid: process.pid });
      else if (m.op === "watch" && typeof m.session === "string" && typeof m.root === "string" && !streams.has(m.id)) void watch({ op: "watch", id: m.id, session: m.session, root: m.root });
      else if (m.op === "cancel") cancel(m.id);
    });
    port.on("close", () => { for (const id of [...streams.keys()]) cancel(id); });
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

  /** The subscriber's stream ends because the host's watch did: the window host is told, then the subscriber closes. */
  endSubscriber(sub: Subscriber, why: string): void {
    sub.end(why);
    this.closeSubscriber(sub);
  }

  /** A subscriber is done: its closing tag is reported, and the last one out closes the `fs.watch`. */
  private closeSubscriber(sub: Subscriber): void {
    if (sub.closed) return;
    sub.closed = true;
    if (sub.ping) clearTimeout(sub.ping);
    sub.ping = null;
    const watcher = sub.watcher;
    watcher.subscribers.delete(sub);
    this.report({ window: sub.window, name: Signal.FILES_WATCH_CLOSED, payload: { session_id: sub.session, change_events: sub.sent } });
    if (watcher.subscribers.size === 0) watcher.release();
  }
}
