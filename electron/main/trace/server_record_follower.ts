// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as fs from "node:fs";
import * as path from "node:path";

let offset = 0;
let rest: Buffer[] = [];
let reading = false;

// The server writes server.jsonl itself (daemon/trace.py _Trace). Its records reach the checker
// from that file as it grows. A line cut short by the read waits, as bytes, for the rest.
export function readServerRecords(folder: string, onRecord: (record: unknown) => void): void {
  if (reading) return;
  reading = true;
  let fd: number | null = null;
  try {
    fd = fs.openSync(path.join(folder, "server.jsonl"), "r");
    const size = fs.fstatSync(fd).size;
    if (size <= offset) return;
    const chunk = Buffer.alloc(size - offset);
    fs.readSync(fd, chunk, 0, chunk.length, offset);
    offset = size;
    const bytes = Buffer.concat([...rest, chunk]);
    const end = bytes.lastIndexOf(10);
    rest = [bytes.subarray(end + 1)];
    for (const line of bytes
      .subarray(0, end + 1)
      .toString("utf8")
      .split("\n")) {
      if (!line) continue;
      let record: unknown;
      try {
        record = JSON.parse(line);
      } catch {
        continue;
      }
      onRecord(record);
    }
  } catch {
    /* no server.jsonl yet */
  } finally {
    if (fd !== null) fs.closeSync(fd);
    reading = false;
  }
}
