// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as fs from "node:fs";
import * as path from "node:path";

/** One trace file's state: its descriptor, byte and loss counts, and the lines waiting to be
 *  written. */
type TraceFile = {
  fd: number | null;
  bytes: number;
  lost: number;
  unreported: number;
  announced: boolean;
  capped: boolean;
  queue: string[];
  draining: boolean;
};

const files = new Map<string, TraceFile>();
let folder: string | null = null;
let windowCap = Infinity;
let written = 0;
let lost = 0;
let sealing = false;

export function openFolder(root: string, name: string): string {
  fs.mkdirSync(root, { recursive: true });
  const made = path.join(root, name);
  fs.mkdirSync(made, { recursive: true });
  folder = made;
  return made;
}

export const traceFolder = (): string | null => folder;

export function capWindowFiles(bytes: number): void {
  windowCap = bytes;
}

export function noteLost(count: number): void {
  lost += count;
}

export const totals = (): { written: number; lost: number } => ({ written, lost });

function fileFor(name: string, within: string): TraceFile {
  let file = files.get(name);
  if (file) return file;
  file = {
    fd: null,
    bytes: 0,
    lost: 0,
    unreported: 0,
    announced: false,
    capped: false,
    queue: [],
    draining: false,
  };
  try {
    file.fd = fs.openSync(path.join(within, name), "a");
  } catch {
    file.fd = null;
  }
  files.set(name, file);
  return file;
}

function loseOne(file: TraceFile): void {
  file.lost += 1;
  file.unreported += 1;
  lost += 1;
}

// A line is accepted into the file's queue synchronously, so the cap, byte and loss accounting stay
// synchronous, and drained to disk with async fs.write, one write in flight per file so lines keep
// their order. Electron's guidance is to keep synchronous file I/O off the main thread; a
// 25,000-chunk streaming session stays responsive. `sealing` is set at the quit flush: the async
// drain stops continuing and `seal` writes what is left, so the trace is whole before the fds
// close.
function drain(file: TraceFile): void {
  if (sealing) return;
  if (file.fd === null) {
    file.queue.length = 0;
    file.draining = false;
    return;
  }
  if (file.queue.length === 0) {
    file.draining = false;
    return;
  }
  file.draining = true;
  const line = file.queue.shift() as string;
  fs.write(file.fd, line, (failure) => {
    if (failure) loseOne(file);
    else written += 1;
    drain(file);
  });
}

export function append(name: string, record: unknown): boolean {
  if (!folder) return false;
  const file = fileFor(name, folder);
  let line: string;
  try {
    line = JSON.stringify(record) + "\n";
  } catch {
    // A record too large to serialize as one string (RangeError: Invalid string length) must not
    // throw out of the writer and crash main; count it as a lost write, like a failed write.
    loseOne(file);
    return false;
  }
  // The test cap binds window files only: main.jsonl must stay whole to report their losses.
  const cap = name.startsWith("window-") ? windowCap : Infinity;
  if (file.fd !== null && !file.capped && file.bytes + line.length <= cap) {
    file.bytes += line.length;
    file.queue.push(line);
    if (!file.draining) drain(file);
    return true;
  } else if (file.fd !== null && !file.capped) {
    file.capped = true;
  }
  loseOne(file);
  return false;
}

// A file's losses reach main.jsonl as TRACE_LOST: the first loss at once, later ones as one count
// when that file next writes (a capped file never does; its total is on APP_QUIT_COMPLETED).
export function takeUnreported(name: string, wrote: boolean): number {
  const file = files.get(name);
  if (!file || file.unreported === 0) return 0;
  if (file.announced && !wrote) return 0;
  const count = file.unreported;
  file.unreported = 0;
  file.announced = true;
  return count;
}

// At quit, drain every file's queue synchronously so the trace is whole and the written/lost counts
// are final before the closing record (S2) and the fd close. `sealing` stops the async drain from
// racing these writes; a single in-flight async write (already handed to libuv) completes on its
// own.
export function seal(): void {
  sealing = true;
  for (const file of files.values()) {
    if (file.fd === null) {
      file.queue.length = 0;
      continue;
    }
    while (file.queue.length > 0) {
      const line = file.queue.shift() as string;
      try {
        fs.writeSync(file.fd, line);
        written += 1;
      } catch {
        loseOne(file);
      }
    }
  }
}

export function closeFiles(): void {
  for (const file of files.values()) {
    if (file.fd === null) continue;
    try {
      fs.closeSync(file.fd);
    } catch {
      /* closing at exit */
    }
  }
}
