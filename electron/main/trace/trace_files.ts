// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as fs from "node:fs";
import * as path from "node:path";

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
    loseOne(file);
    return false;
  }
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

export function takeUnreported(name: string, wrote: boolean): number {
  const file = files.get(name);
  if (!file || file.unreported === 0) return 0;
  if (file.announced && !wrote) return 0;
  const count = file.unreported;
  file.unreported = 0;
  file.announced = true;
  return count;
}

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
    } catch {}
  }
}
