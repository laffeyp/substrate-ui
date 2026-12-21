// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication, Locator, Page } from "playwright";
import { Signal } from "../../src/renderer/vocabulary/signals.gen";
import { forEachJsonlLine, windowRecords, type WindowRecord } from "../library/trace_reading";
import type { Launch } from "../library/launch";
import { printVerdicts, POLL_MS, Steps, sleep } from "../library/step_verdicts";
import { paneState, sendFromPane } from "../library/pane_driving";
import { chromiumConnections } from "../library/process_lookup";
import { Network, isTurnPost, pendingLine, type Tracked } from "../library/request_tracker";
import type { Session, TurnStart } from "../library/streaming_sessions";

export const PANES = Number(process.env.PANES ?? 6);
export const TURNS = (process.env.CONTROLS_TURNS ?? "node") as TurnStart;
export const LINK_PANE = 2;
export const BOUND = 5_000;
export const BUILD_BOUND = 10_000;

export const net = new Network();

export const allTracked = (): Tracked[] => net.tracked;
export const pendingAll = (): Tracked[] =>
  allTracked().filter((entry) => entry.tResponse === null && entry.tEnd === null);

export const waitingLines = () => pendingAll().map((entry) => pendingLine(entry));
export const steps = new Steps(undefined, waitingLines);

export const pool = { port: "", peakOccupied: 0 };
export const occupancyLog: string[] = [];

export function poolLine(): string {
  const open = net.streamsOpen(1).length;
  const waitingStreams = net.pendingNow(1).filter((entry) => entry.type === "eventsource").length;
  const held = net.heldTurns(1).length;
  const other = net
    .pendingNow(1)
    .filter((entry) => entry.type !== "eventsource" && !isTurnPost(entry)).length;
  const inHost = net
    .pendingNow(1)
    .filter((entry) => entry.via !== "network" && entry.type === "fetch").length;
  const connections = chromiumConnections(pool.port);
  pool.peakOccupied = Math.max(pool.peakOccupied, connections);
  return `${open} streams open, ${waitingStreams} waiting for a connection, ${held} turn POST(s) held, ${other} other request(s) pending; ${inHost} request(s) pending at the client boundary (running in the window host); Chromium holds ${connections} connection(s) to the daemon (the pool is six)`;
}

export interface RowSpec {
  id: string;
  request: string;
  trigger: string;
  bound: number;
  match: (entry: Tracked) => boolean;
  shown: boolean;
}

export interface Probe {
  t0: number;
  pool: string;
  note?: string;
}

export const rowLines: string[] = [];
export const rowIds = new Set<string>();
const rowClock = new Map<string, { t0: number; bound: number }>();

export function begin(): Probe {
  const pool = poolLine();
  return { t0: Date.now(), pool };
}

export async function shownWithin(
  bound: number,
  t0: number,
  read: () => Promise<boolean>,
): Promise<number | null> {
  while (Date.now() - t0 <= bound) {
    if (await read().catch(() => false)) return Date.now() - t0;
    await sleep(POLL_MS);
  }
  return null;
}

export const sentSince = (spec: RowSpec, probe: Probe): Tracked | undefined =>
  allTracked().find((entry) => entry.win === 1 && entry.t0 >= probe.t0 && spec.match(entry));

interface Found {
  entry: Tracked | undefined;
  sentMs: number | null;
  answeredMs: number | null;
  age: number | null;
}

function found(spec: RowSpec, probe: Probe): Found {
  const entry = sentSince(spec, probe);
  const answered = entry !== undefined && entry.tResponse !== null;
  return {
    entry,
    sentMs: entry ? entry.t0 - probe.t0 : null,
    answeredMs: entry && answered ? (entry.tResponse as number) - probe.t0 : null,
    age: entry && !answered ? Date.now() - entry.t0 : null,
  };
}

const sentText = (f: Found) => (f.entry ? `sent +${f.sentMs} ms` : "never sent");
const shownText = (spec: RowSpec, shownMs: number | null) =>
  !spec.shown
    ? "answer only"
    : shownMs === null
      ? "not shown within the bound"
      : `shown ${shownMs} ms`;
const answerText = (f: Found) =>
  f.answeredMs !== null
    ? `answered ${f.answeredMs} ms`
    : f.entry
      ? `never answered (pending ${f.age} ms)`
      : "no answer";

function whyOf(spec: RowSpec, f: Found, timed: number | null, note: string): string {
  const tail = note ? ` (${note})` : "";
  if (!f.entry) return `${spec.request} was never sent${tail}`;
  if (f.answeredMs === null) return `${spec.request} had no answer after ${f.age} ms`;
  if (timed === null)
    return `${spec.request} answered in ${f.answeredMs} ms and the window did not show it within the bound${tail}`;
  return `${spec.request} took ${timed} ms${tail}`;
}

export function record(spec: RowSpec, probe: Probe, shownMs: number | null, note = ""): void {
  rowIds.add(spec.id.split(" ")[0]);
  rowClock.set(spec.id, { t0: probe.t0, bound: spec.bound });
  const f = found(spec, probe);
  const line = `${spec.id} | ${spec.request} | ${spec.trigger} | pool: ${probe.pool} | ${sentText(f)} | ${answerText(f)} | ${shownText(spec, shownMs)}${note ? ` | ${note}` : ""}`;
  rowLines.push(line);
  console.log(`controls_load: ${line}`);
  const timed = spec.shown ? shownMs : f.answeredMs;
  const ok =
    f.entry !== undefined && f.answeredMs !== null && timed !== null && timed <= spec.bound;
  steps.verdicts.push({
    name: `${spec.id}: ${spec.request} from ${spec.trigger}`,
    bound: spec.bound,
    ms: timed ?? spec.bound,
    ok,
    why: whyOf(spec, f, timed, note),
    streams: "",
    ...(ok ? {} : { pending: waitingLines() }),
  });
}

export function unreached(spec: RowSpec, probe: Probe, why: string): void {
  record(spec, probe, null, why);
}

export async function row(
  spec: RowSpec,
  act: (probe: Probe) => Promise<number | null>,
): Promise<void> {
  const probe = begin();
  let shown: number | null = null;
  let note = "";
  try {
    shown = await act(probe);
  } catch (err) {
    note = (err as Error).message.split("\n")[0];
  }
  record(spec, probe, shown, [note, probe.note].filter(Boolean).join("; "));
}

export const idOf = (win: Page, pane: number) =>
  paneState(win, pane).then((state) => state?.sessionId ?? "");

export const hasRow = (win: Page, pane: number, kind: string, prefix: string, skip: number) =>
  win.evaluate<boolean>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return false;
  var rows = c.snapshot().transcript.filter(function (r) { return r.kind === ${JSON.stringify(kind)} && String(r.text || "").indexOf(${JSON.stringify(prefix)}) === 0; });
  return rows.length > ${skip};
})()`);

export const countRows = (win: Page, pane: number, kind: string, prefix: string) =>
  win.evaluate<number>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return 0;
  return c.snapshot().transcript.filter(function (r) { return r.kind === ${JSON.stringify(kind)} && String(r.text || "").indexOf(${JSON.stringify(prefix)}) === 0; }).length;
})()`);

export async function typeLine(win: Page, pane: number, text: string): Promise<string> {
  await sendFromPane(win, pane, text);
  return "";
}

export const domClick = (target: Locator) =>
  target.evaluate((element) => {
    (element as HTMLElement).click();
  });

export async function clickText(win: Page, within: string, label: string): Promise<void> {
  const found = await win.evaluate<boolean>(`(function () {
    var root = document.querySelector(${JSON.stringify(within)});
    if (!root) return false;
    var hit = Array.prototype.slice.call(root.querySelectorAll('span')).filter(function (e) { return e.textContent === ${JSON.stringify(label)}; })[0];
    if (!hit) return false;
    hit.click();
    return true;
  })()`);
  if (!found) throw new Error(`no "${label}" in ${within}`);
}

export interface Rig {
  app: ElectronApplication;
  win: Page;
  api: Session;
  sessions: string[];
  target: string;
  workspace: string;
}

export const notExercised = new Map<string, string>();

const WINDOW_TAGS: [Signal, string][] = [
  [Signal.SESSIONS_LOADED, "C02"],
  [Signal.WORKSPACE_ADDED, "C07"],
  [Signal.SESSION_OPEN_ACKED, "C10"],
  [Signal.ASSAYS_LOADED, "C04"],
  [Signal.SPEC_VALIDATED, "C21"],
  [Signal.SPEC_BUILT, "C23"],
  [Signal.TURN_INTERRUPTED, "C29"],
  [Signal.SESSION_RENAMED, "C28"],
  [Signal.SESSION_END_REQUESTED, "C19"],
];

function traceVerdict(tag: string, rowId: string, walls: number[]): string {
  const clock = rowClock.get(rowId) ?? { t0: Infinity, bound: 0 };
  const first = walls.filter((wall) => wall >= clock.t0).sort((a, b) => a - b)[0];
  const after = first === undefined ? null : first - clock.t0;
  const ok = after !== null && after <= clock.bound;
  const why =
    after === null
      ? `${walls.length} written, none after row ${rowId}'s action started`
      : `written ${after} ms after the action (bound ${clock.bound} ms)`;
  steps.verdicts.push({
    name: `the trace holds ${tag} within ${rowId}'s bound`,
    bound: clock.bound,
    ms: after ?? 0,
    ok,
    why,
    streams: "",
  });
  return `${tag} ${walls.length}${after === null ? "" : ` (first +${after} ms)`}`;
}

export function printTrace(launch: Launch): void {
  const records = windowRecords(launch) as (WindowRecord & { wall: string })[];
  const parts = WINDOW_TAGS.filter(([, rowId]) => !notExercised.has(rowId)).map(([tag, rowId]) =>
    traceVerdict(
      tag,
      rowId,
      records
        .filter((record) => record.name === String(tag))
        .map((record) => Date.parse(record.wall)),
    ),
  );
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  const links: number[] = [];
  forEachJsonlLine(join(traces, boot, "main.jsonl"), (line) => {
    const record = JSON.parse(line) as { name: string; wall: string };
    if (record.name === String(Signal.DEEP_LINK_RECEIVED)) links.push(Date.parse(record.wall));
  });
  parts.push(traceVerdict(String(Signal.DEEP_LINK_RECEIVED), "D19", links));
  console.log(`controls_load: trace — ${parts.join("; ")}`);
}

export function printReport(): void {
  printVerdicts("controls_load", steps.verdicts);
  console.log("controls_load: the pool's occupancy:");
  for (const line of occupancyLog) console.log(`  ${line}`);
  const missing = [
    "C02",
    "C04",
    "C05",
    "C07",
    "C08",
    "C10",
    "C19",
    "C21",
    "C22",
    "C23",
    "C24",
    "C26",
    "C27",
    "C28",
    "C29",
    "D19",
  ].filter((id) => !rowIds.has(id));
  console.log(
    `controls_load: ${rowIds.size} of the 16 inventory rows have a line above${missing.length ? `; no line for ${missing.join(", ")}` : ""}${notExercised.size ? `; not exercised: ${[...notExercised].map(([id, why]) => `${id} (${why})`).join("; ")}` : ""}`,
  );
}
