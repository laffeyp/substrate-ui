// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as fs from "node:fs";
import * as path from "node:path";
import { Signal } from "../../shared/signals.gen";

export type UnfinishedBoot = {
  boot_id: string;
  last: { name: unknown; proc_seq: unknown; wall: unknown } | null;
  expected: Signal;
};

const TAIL_BYTES = 64 * 1024;

function lastRecord(mainFile: string): Record<string, unknown> | null {
  const fd = fs.openSync(mainFile, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const length = Math.min(size, TAIL_BYTES);
    const tail = Buffer.alloc(length);
    fs.readSync(fd, tail, 0, length, size - length);
    for (const line of tail.toString("utf8").split("\n").reverse()) {
      if (!line.trim()) continue;
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

export function unfinishedPreviousBoot(root: string, current: string): UnfinishedBoot | null {
  let prior: string | undefined;
  try {
    prior = fs
      .readdirSync(root)
      .filter((name) => name !== current && /^\d{8}-\d{6}-[0-9a-f]+$/.test(name))
      .sort()
      .pop();
  } catch {
    return null;
  }
  if (!prior) return null;
  let last: Record<string, unknown> | null;
  try {
    last = lastRecord(path.join(root, prior, "main.jsonl"));
  } catch {
    return null;
  }
  if (last && last.name === Signal.APP_QUIT_COMPLETED) return null;
  return {
    boot_id: prior,
    last: last ? { name: last.name, proc_seq: last.proc_seq, wall: last.wall } : null,
    expected: Signal.APP_QUIT_COMPLETED,
  };
}
