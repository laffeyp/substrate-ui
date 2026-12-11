// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Read a JSONL file line by line without building one giant string. A streaming window trace can
 *  exceed V8's ~512 MB string limit, so `readFileSync(file, "utf8").split("\n")` throws
 *  ERR_STRING_TOO_LONG; reading the file as a Buffer and slicing on newline bytes decodes one line at
 *  a time instead. */
export function forEachJsonlLine(file: string, fn: (line: string) => void): void {
  const buf = readFileSync(file);
  let start = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0a) {
      if (i > start) fn(buf.toString("utf8", start, i));
      start = i + 1;
    }
  }
  if (start < buf.length) fn(buf.toString("utf8", start, buf.length));
}

/** Every INVARIANT_BROKEN in a launch's main.jsonl files, as "rule state" lines. */
export function brokenRules(state: string): string[] {
  const traces = join(state, "electron", "logs", "traces");
  if (!existsSync(traces)) return [];
  const out: string[] = [];
  for (const boot of readdirSync(traces)) {
    const file = join(traces, boot, "main.jsonl");
    if (!existsSync(file)) continue;
    forEachJsonlLine(file, (line) => {
      if (!line.includes('"INVARIANT_BROKEN"')) return;
      const p = (JSON.parse(line) as { payload: { rule: string; context: { state: unknown; recent: { name: string; process: string; pane_id?: number | null; payload?: Record<string, unknown> }[] } } }).payload;
      const last = p.context.recent.slice(-8).map((r) => `${r.process}${r.pane_id != null ? ":" + r.pane_id : ""} ${r.name}${r.payload?.seq !== undefined ? " seq=" + String(r.payload.seq) : ""}`).join(", ");
      out.push(`${p.rule} ${JSON.stringify(p.context.state).slice(0, 300)}; last records: ${last}`);
    });
  }
  return out;
}

/** A window's records from the launch's latest boot (sprint 360). Read after the app has closed, so
 *  the file is complete. */
export interface WindowRecord { proc_seq: number; pane_id: number | null; name: string; payload: Record<string, unknown> }
export function windowRecords(launch: { state: string }, windowId = 1): WindowRecord[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop()!;
  return readFileSync(join(traces, boot, `window-${windowId}.jsonl`), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as WindowRecord);
}

export function bootedPayload(state: string): Record<string, unknown> {
  const traces = join(state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop()!;
  let payload: Record<string, unknown> | undefined;
  forEachJsonlLine(join(traces, boot, "main.jsonl"), (line) => {
    if (payload !== undefined || !line.includes("APP_BOOTED")) return;
    const record = JSON.parse(line) as { name: string; payload: Record<string, unknown> };
    if (record.name === "APP_BOOTED") payload = record.payload;
  });
  if (payload === undefined) throw new Error("main.jsonl holds no APP_BOOTED");
  if (buildKind() === "packaged" && payload.packaged !== true) {
    throw new Error(`APP_BOOTED packaged ${String(payload.packaged)}`);
  }
  return payload;
}

export function buildKind(): "packaged" | "source" {
  return process.env.SHAKEOUT_APP ? "packaged" : "source";
}
