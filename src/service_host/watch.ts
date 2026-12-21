// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The watches of workspaces: one `fs.watch` for each, shared by everyone who watches it, and the
// text of the event stream each subscriber is sent.
//
// The text is the daemon's, so a page cannot tell the two apart: `ready` once, with the count of
// files in the first walk and whether it stopped at its cap; then the changes, sorted by path, each
// time there are some; and a ping after a silence.
//
// An `fs.watch` event gives a name and not what happened to it, so it only says that a walk is due.
// The walk follows `SETTLE_MS` after the first event of a burst, and every `WATCH_FLOOR_MS` whether
// or not an event came. What a subscriber is sent is the difference between its last walk and the
// new one. A name the walk leaves out starts none.

import * as fs from "node:fs";
import * as path from "node:path";
import { Signal, type SignalPayloads } from "../shared/signals.gen";
import { WRITE_TEMP_PREFIX } from "./daemon_forms";
import {
  WATCH_MAX_FILES,
  snapshotChanges,
  takeSnapshot,
  type Change,
  type Snapshot,
} from "./snapshot";

const WATCH_PING_MS = 15_000;
const WATCH_FLOOR_MS = 500;
const SETTLE_MS = 50;

export const WATCH_HEAD: ReadonlyArray<readonly [string, string]> = [
  ["content-type", "text/event-stream"],
  ["cache-control", "no-cache"],
  ["x-accel-buffering", "no"],
];

export const readyFrame = (files: number, truncated: boolean): string =>
  `event: ready\ndata: ${JSON.stringify({ files, truncated })}\n\n`;
const changesFrame = (changes: Change[]): string => `data: ${JSON.stringify({ changes })}\n\n`;
export const PING_FRAME = ": ping\n\n";

export type WatchReport =
  | { name: Signal.FILES_WATCH_OPENED; payload: SignalPayloads[Signal.FILES_WATCH_OPENED] }
  | { name: Signal.FILES_WATCH_CLOSED; payload: SignalPayloads[Signal.FILES_WATCH_CLOSED] };

export type WatchFn = (
  root: string,
  options: { recursive: true; persistent: false },
  listener: (event: string, name: string | null) => void,
) => fs.FSWatcher;

function ignoredEvent(name: string | null): boolean {
  if (name === null) return false;
  const parts = name.split(path.sep).filter((part) => part !== "");
  if (parts.slice(0, -1).includes(".git")) return true;
  const last = parts[parts.length - 1] ?? "";
  return last.startsWith(WRITE_TEMP_PREFIX);
}

export interface WatchOptions {
  watch?: WatchFn;
  pingMs?: number;
  settleMs?: number;
  floorMs?: number;
  maxFiles?: number;
}

export interface WatchStats {
  watchers: number;
  subscribers: number;
  fsWatchOpened: number;
  fsWatchClosed: number;
  walks: number;
}

export interface Subscriber {
  readonly watcher: Watcher;
  readonly session: string;
  readonly window: number;
  end(why: string): void;
  before: Snapshot;
  sent: number;
  send(text: string): void;
  lastWrite: number;
  ping: NodeJS.Timeout | null;
  closed: boolean;
}

interface WatchSettings {
  watch: WatchFn;
  settleMs: number;
  floorMs: number;
  maxFiles: number;
}

export class Watcher {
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
    private readonly settings: WatchSettings,
    private readonly owner: Watchers,
  ) {}

  async open(): Promise<void> {
    this.fsw = this.settings.watch(
      this.root,
      { recursive: true, persistent: false },
      (_event, name) => {
        if (ignoredEvent(name)) return;
        this.dirty = true;
        this.schedule();
      },
    );
    this.owner.noteOpened();
    this.fsw.on("error", () => this.die("the watch failed"));
    this.walking = true;
    this.dirty = false;
    const first = await takeSnapshot(this.root, this.settings.maxFiles);
    this.owner.noteWalk();
    this.snapshot = first.files;
    this.truncated = first.truncated;
    this.walking = false;
    if (this.dirty) this.schedule();
    if (!this.dead)
      this.floor = setInterval(() => {
        this.dirty = true;
        this.schedule();
      }, this.settings.floorMs);
  }

  private schedule(): void {
    if (this.timer || this.walking || this.dead) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.walk();
    }, this.settings.settleMs);
  }

  private async walk(): Promise<void> {
    if (this.dead || this.walking) return;
    this.walking = true;
    this.dirty = false;
    let next: { files: Snapshot; truncated: boolean };
    try {
      next = await takeSnapshot(this.root, this.settings.maxFiles);
    } catch {
      this.walking = false;
      this.die("the walk failed");
      return;
    }
    this.owner.noteWalk();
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

  private die(why: string): void {
    if (this.dead) return;
    for (const sub of [...this.subscribers]) this.owner.endSubscriber(sub, why);
    this.release();
  }

  release(): void {
    this.dead = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.floor) clearInterval(this.floor);
    this.floor = null;
    if (this.fsw) {
      this.fsw.close();
      this.owner.noteClosed();
    }
    this.fsw = null;
    this.owner.drop(this);
  }
}

export class Watchers {
  private readonly settings: WatchSettings;
  private readonly pingMs: number;
  private readonly watchers = new Map<string, Watcher>();
  private readonly opening = new Map<string, Promise<Watcher>>();
  private fsWatchOpened = 0;
  private fsWatchClosed = 0;
  private walks = 0;

  constructor(
    options: WatchOptions,
    private readonly report: (message: { window: number } & WatchReport) => void,
  ) {
    this.settings = {
      watch: options.watch ?? ((root, opts, listener) => fs.watch(root, opts, listener)),
      settleMs: options.settleMs ?? SETTLE_MS,
      floorMs: options.floorMs ?? WATCH_FLOOR_MS,
      maxFiles: options.maxFiles ?? WATCH_MAX_FILES,
    };
    this.pingMs = options.pingMs ?? WATCH_PING_MS;
  }

  stats(): WatchStats {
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

  noteOpened(): void {
    this.fsWatchOpened += 1;
  }

  noteClosed(): void {
    this.fsWatchClosed += 1;
  }

  noteWalk(): void {
    this.walks += 1;
  }

  drop(watcher: Watcher): void {
    if (this.watchers.get(watcher.root) === watcher) this.watchers.delete(watcher.root);
  }

  async watcherFor(real: string): Promise<Watcher> {
    const held = this.watchers.get(real);
    if (held) return held;
    const pending = this.opening.get(real);
    if (pending) return pending;
    const made = (async () => {
      const watcher = new Watcher(real, this.settings, this);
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

  arm(sub: Subscriber): void {
    if (sub.ping) clearTimeout(sub.ping);
    if (sub.closed) return;
    sub.ping = setTimeout(() => {
      sub.ping = null;
      if (sub.closed) return;
      sub.send(PING_FRAME);
    }, this.pingMs);
  }

  endSubscriber(sub: Subscriber, why: string): void {
    sub.end(why);
    this.closeSubscriber(sub);
  }

  closeSubscriber(sub: Subscriber): void {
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
