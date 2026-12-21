// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app } from "electron";
import * as fs from "node:fs";
import * as path from "node:path";

export function log(...args: unknown[]): void {
  process.stderr.write("[electron] " + args.join(" ") + "\n");
}

type Write = (chunk: string | Uint8Array, ...rest: unknown[]) => boolean;

export function setupLogFile(): string | null {
  if (!app.isPackaged) return null;
  let logsDir, logPath;
  try {
    logsDir = app.getPath("logs");
  } catch (failure) {
    const reason = (failure as Error).message;
    process.stderr.write("[electron] setupLogFile: app.getPath('logs') threw: " + reason + "\n");
    return null;
  }
  try {
    fs.mkdirSync(logsDir, { recursive: true });
    logPath = path.join(logsDir, "substrate.log");
    const stream = fs.createWriteStream(logPath, { flags: "a" });
    stream.write("\n=== " + new Date().toISOString() + " app boot ===\n");
    const origWrite = process.stderr.write.bind(process.stderr) as Write;
    process.stderr.write = (chunk, ...rest) => {
      try {
        stream.write(chunk);
      } catch {}
      return origWrite(chunk, ...rest);
    };
    process.stderr.write("[electron] log file: " + logPath + "\n");
    return logPath;
  } catch (failure) {
    const reason = (failure as Error).message;
    process.stderr.write(
      "[electron] setupLogFile: mkdir/stream failed at " + logsDir + ": " + reason + "\n",
    );
    return null;
  }
}
