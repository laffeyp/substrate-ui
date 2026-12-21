// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Signal, type SignalPayloads } from "../../src/shared/signals.gen";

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

export function traceFolder(state: string): string {
  const traces = join(state, "electron", "logs", "traces");
  return join(traces, readdirSync(traces).sort().pop() as string);
}

export function writtenRecords<T>(launch: { state: string }, file: string): T[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  if (!existsSync(traces)) return [];
  const path = join(traces, readdirSync(traces).sort().pop() as string, file);
  if (!existsSync(path)) return [];
  const out: T[] = [];
  forEachJsonlLine(path, (line) => {
    out.push(JSON.parse(line) as T);
  });
  return out;
}

export function traceRecords<T>(state: string, file: string): T[] {
  const text = readFileSync(join(traceFolder(state), file), "utf8");
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}

export interface InvariantBreak {
  rule: string;
  pane: number | null;
}

interface RecentRecord {
  name: string;
  process: string;
  pane_id?: number | null;
  payload?: Record<string, unknown>;
}

interface BrokenPayload {
  rule: string;
  context: { state: { pane_id?: number | null }; recent: RecentRecord[] };
}

function brokenPayloads(state: string): BrokenPayload[] {
  const traces = join(state, "electron", "logs", "traces");
  if (!existsSync(traces)) return [];
  const out: BrokenPayload[] = [];
  for (const boot of readdirSync(traces)) {
    const file = join(traces, boot, "main.jsonl");
    if (!existsSync(file)) continue;
    forEachJsonlLine(file, (line) => {
      if (!line.includes('"INVARIANT_BROKEN"')) return;
      out.push((JSON.parse(line) as { payload: BrokenPayload }).payload);
    });
  }
  return out;
}

export function invariantBreaks(state: string): InvariantBreak[] {
  return brokenPayloads(state).map((payload) => ({
    rule: payload.rule,
    pane: payload.context.state.pane_id ?? null,
  }));
}

function describeRecent(record: RecentRecord): string {
  const pane = record.pane_id != null ? ":" + record.pane_id : "";
  const seq = record.payload?.seq !== undefined ? " seq=" + String(record.payload.seq) : "";
  return `${record.process}${pane} ${record.name}${seq}`;
}

export function brokenRules(state: string): string[] {
  return brokenPayloads(state).map((payload) => {
    const last = payload.context.recent.slice(-8).map(describeRecent).join(", ");
    const context = JSON.stringify(payload.context.state).slice(0, 300);
    return `${payload.rule} ${context}; last records: ${last}`;
  });
}

export interface WindowRecord {
  proc_seq: number;
  pane_id: number | null;
  name: string;
  payload: Record<string, unknown>;
}
export function windowRecords(launch: { state: string }, windowId = 1): WindowRecord[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boots = existsSync(traces) ? readdirSync(traces).sort() : [];
  if (boots.length === 0) throw new Error(`no boot trace under ${traces}`);
  const boot = join(traces, boots[boots.length - 1]);
  const file = join(boot, `window-${windowId}.jsonl`);
  if (!existsSync(file)) throw new Error(`no window-${windowId}.jsonl in ${boot}`);
  const records: WindowRecord[] = [];
  forEachJsonlLine(file, (line) => {
    records.push(JSON.parse(line) as WindowRecord);
  });
  return records;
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

export function latestBoot(state: string): string {
  const traces = join(state, "electron", "logs", "traces");
  return join(traces, readdirSync(traces).sort().pop() as string);
}
export interface MainRec<K extends Signal = Signal> {
  proc_seq: number;
  window_id: number | null;
  name: K;
  payload: SignalPayloads[K];
}
export function mainRecords(launch: { state: string }): MainRec[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  return readFileSync(join(traces, boot, "main.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as MainRec);
}
export function recordsOf<K extends Signal>(all: MainRec[], tag: K): MainRec<K>[] {
  return all.filter((rec): rec is MainRec<K> => rec.name === tag);
}

export function wallsOf(
  launch: { state: string },
  file: string,
  tag: string,
  windowId?: number,
): number[] {
  let text: string;
  try {
    text = readFileSync(join(traceFolder(launch.state), file), "utf8");
  } catch {
    return [];
  }
  const walls: number[] = [];
  for (const line of text.split("\n")) {
    if (!line.includes(`"${tag}"`)) continue;
    const record = JSON.parse(line) as { name: string; wall: string; window_id: number | null };
    if (record.name === tag && (windowId === undefined || record.window_id === windowId)) {
      walls.push(Date.parse(record.wall));
    }
  }
  return walls;
}

export function openedWindows(launch: { state: string }): { id: number; wall: number }[] {
  let text: string;
  try {
    text = readFileSync(join(traceFolder(launch.state), "main.jsonl"), "utf8");
  } catch {
    return [];
  }
  const opened = String(Signal.WINDOW_OPENED);
  const found: { id: number; wall: number }[] = [];
  for (const line of text.split("\n")) {
    if (!line.includes(`"${opened}"`)) continue;
    const record = JSON.parse(line) as { name: string; wall: string; window_id: number };
    if (record.name === opened) {
      found.push({ id: record.window_id, wall: Date.parse(record.wall) });
    }
  }
  return found;
}

interface TraceRecord {
  name: string;
  wall: string;
  payload: Record<string, unknown>;
}

export function fileServiceRecords(
  launch: { state: string },
  names: readonly Signal[],
): TraceRecord[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  const wanted = new Set<string>(names.map(String));
  return ["server.jsonl", "main.jsonl"]
    .flatMap((file) =>
      readFileSync(join(traces, boot, file), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as TraceRecord),
    )
    .filter((record) => wanted.has(record.name))
    .sort((left, right) => Date.parse(left.wall) - Date.parse(right.wall));
}
