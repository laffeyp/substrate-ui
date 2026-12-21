// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The pool of Worker threads that searches and replaces run in, one Worker a job.
//
// The service host's event loop serves every window's watch, read, listing and diff, and one match
// of a pattern that backtracks without end (`(a+)+$` over a run of `a`) never returns. So the loop
// only posts a job and waits. A cancel calls `worker.terminate()`, which stops the match where it
// is and ends the thread. A Worker that finishes its job waits a while for the next one.

import { existsSync } from "node:fs";
import * as path from "node:path";
import { Worker } from "node:worker_threads";
import type { SearchJob, SearchRunner, SearchSuccess } from "./search_job";

interface Slot {
  worker: Worker;
  killedAt: number | null;
  idleTimer: NodeJS.Timeout | null;
}

export interface SearchWorkerOptions {
  maxIdle?: number;
  idleMs?: number;
  memoryMb?: number;
  entry?: string;
}

export interface SearchWorkerStats {
  spawned: number;
  exited: number;
  busy: number;
  idle: number;
  killed: number;
  killExitMs: number[];
}

const MAX_IDLE = 1;
const IDLE_MS = 30_000;
const MEMORY_MB = 1024;

function workerEntry(): string {
  const compiled = path.join(__dirname, "search_worker.js");
  return existsSync(compiled) ? compiled : path.join(__dirname, "search_worker.ts");
}

export class SearchWorkers {
  private readonly idle: Slot[] = [];
  private readonly maxIdle: number;
  private readonly idleMs: number;
  private readonly memoryMb: number;
  private readonly entry: string;
  private busy = 0;
  private spawned = 0;
  private exited = 0;
  private killed = 0;
  private readonly killExitMs: number[] = [];

  constructor(options: SearchWorkerOptions = {}) {
    this.maxIdle = options.maxIdle ?? MAX_IDLE;
    this.idleMs = options.idleMs ?? IDLE_MS;
    this.memoryMb = options.memoryMb ?? MEMORY_MB;
    this.entry = options.entry ?? workerEntry();
  }

  stats(): SearchWorkerStats {
    return {
      spawned: this.spawned,
      exited: this.exited,
      busy: this.busy,
      idle: this.idle.length,
      killed: this.killed,
      killExitMs: [...this.killExitMs],
    };
  }

  readonly run: SearchRunner = (job, signal) => {
    if (signal.aborted) return Promise.resolve(null);
    const slot = this.take();
    if (slot === null) return Promise.resolve(null);
    return new Promise<SearchSuccess | null>((resolve) => this.start(slot, job, signal, resolve));
  };

  close(): void {
    for (const slot of [...this.idle]) this.retire(slot);
  }

  private start(
    slot: Slot,
    job: SearchJob,
    signal: AbortSignal,
    resolve: (done: SearchSuccess | null) => void,
  ): void {
    const { worker } = slot;
    this.busy += 1;
    let over = false;
    const finish = (done: SearchSuccess | null, reusable: boolean): void => {
      if (over) return;
      over = true;
      this.busy -= 1;
      signal.removeEventListener("abort", onAbort);
      worker.off("message", onMessage);
      worker.off("error", onError);
      worker.off("exit", onExit);
      if (reusable) this.park(slot);
      resolve(done);
    };
    const onMessage = (message: unknown): void => finish(doneOf(message), true);
    const onError = (): void => finish(null, false);
    const onExit = (): void => finish(null, false);
    const onAbort = (): void => {
      this.kill(slot);
      finish(null, false);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    worker.on("message", onMessage);
    worker.on("error", onError);
    worker.on("exit", onExit);
    try {
      worker.postMessage(job);
    } catch {
      this.kill(slot);
      finish(null, false);
    }
  }

  private take(): Slot | null {
    const parked = this.idle.pop();
    if (parked !== undefined) {
      if (parked.idleTimer !== null) clearTimeout(parked.idleTimer);
      parked.idleTimer = null;
      parked.worker.ref();
      return parked;
    }
    return this.spawn();
  }

  private spawn(): Slot | null {
    let worker: Worker;
    try {
      worker = new Worker(this.entry, {
        resourceLimits: { maxOldGenerationSizeMb: this.memoryMb },
      });
    } catch {
      return null;
    }
    const slot: Slot = { worker, killedAt: null, idleTimer: null };
    this.spawned += 1;
    worker.on("error", () => undefined);
    worker.once("exit", () => this.gone(slot));
    return slot;
  }

  private park(slot: Slot): void {
    if (this.idle.length >= this.maxIdle) {
      void slot.worker.terminate();
      return;
    }
    slot.worker.unref();
    slot.idleTimer = setTimeout(() => {
      this.retire(slot);
    }, this.idleMs);
    slot.idleTimer.unref();
    this.idle.push(slot);
  }

  private retire(slot: Slot): void {
    this.forget(slot);
    void slot.worker.terminate();
  }

  private kill(slot: Slot): void {
    if (slot.killedAt !== null) return;
    slot.killedAt = performance.now();
    this.killed += 1;
    void slot.worker.terminate();
  }

  private forget(slot: Slot): void {
    const at = this.idle.indexOf(slot);
    if (at >= 0) this.idle.splice(at, 1);
    if (slot.idleTimer !== null) clearTimeout(slot.idleTimer);
    slot.idleTimer = null;
  }

  private gone(slot: Slot): void {
    this.exited += 1;
    this.forget(slot);
    if (slot.killedAt !== null) this.killExitMs.push(performance.now() - slot.killedAt);
  }
}

function doneOf(message: unknown): SearchSuccess | null {
  if (typeof message !== "object" || message === null || !("done" in message)) return null;
  return (message as { done: SearchSuccess | null }).done;
}

export const searchWorkers = new SearchWorkers();
