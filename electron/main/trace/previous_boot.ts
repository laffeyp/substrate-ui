// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as fs from "node:fs";
import * as path from "node:path";
import { Signal } from "../../signals.gen";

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
    // The last whole line; a line cut short by the kill is not a record.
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

// S2: APP_QUIT_COMPLETED is main's last record of a boot. main's writer refuses records after it,
// so the rule breaks only when a boot ends without it, killed or crashed, and that boot cannot say
// so. One app runs per machine (the single-instance lock), so when this boot opens its trace the
// boot before it in the same folder has ended: read the end of its main.jsonl and report a missing
// closing record.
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
    /* no main.jsonl: a boot that never opened its trace wrote no record to close */
    return null;
  }
  if (last && last.name === Signal.APP_QUIT_COMPLETED) return null;
  return {
    boot_id: prior,
    last: last ? { name: last.name, proc_seq: last.proc_seq, wall: last.wall } : null,
    expected: Signal.APP_QUIT_COMPLETED,
  };
}
