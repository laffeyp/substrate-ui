// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The connection refactor's baselines (sprint 658; stage 1). Three numbers later stages must not worsen, each
// measured RUNS times (default 10) on today's build, reported as median and p90 with the machine and commit:
//
//   quit-1w, quit-4w  The quit on a busy page, with one window and with four. Each window holds PANES streaming
//                     session panes (default 3) and the editor in the first, driven by lib/window_load.ts the way
//                     card 664's gate drives them (four_windows_load.ts); then the app quits as ⌘Q does
//                     (app.quit()). Two times per run: until the app's process exits, and until its backend has
//                     gone too (the number cards 657 and 664 call "quit", 3000 ms bound there).
//   w1-open           The W1 gate's open time. The record is built once the way harness/shakeout/long_session_open.ts
//                     builds it (2500 turns of a Claude Code session continued with one bash that streams tens of
//                     thousands of chunks); each run opens that session from a substrate:// link in a fresh launch and
//                     reads the window's trace as the gate does. Open time is from the link to the first
//                     TRANSCRIPT_ROW_DRAWN at or past the record's last seq minus 500 (the gate's "last row drawn"),
//                     taken from that row's `wall` stamp, and also to the first row of any seq.
//   main's own load   From OUTSIDE main (the card changes no app code), during each busy-page run, from the
//                     interval between the first stream starting and the quit: main's CPU seconds per second from
//                     `ps -o time` every 500 ms; the records main checked per second, from the `wall` of every record
//                     in main.jsonl, window-*.jsonl and server.jsonl (main checks each one once); and the time in
//                     readServerRecords (electron/main.ts:144–171), which is not observable from outside, so it is
//                     rebuilt from parts measured here: the per-call cost of its early-return path (open, fstat, close
//                     of the run's server.jsonl, 20,000 calls) times the calls main made (4 a second from the timer
//                     plus one per record main checks that is not a server record), plus the parse and
//                     electron/main/invariants `see` cost per server record, each timed over the run's own records.
//
// Run: `npm run gate:baselines` (all three; RUNS=10), or BASELINES=quit-1w,quit-4w,w1-open and RUNS=n to choose.
// SHAKEOUT_APP=<Substrate.app> runs the bundle. Each measurement is one child process of this script
// (`--one <kind>`), so a run that breaks a rule of the vocabulary (launchArgs's cleanup exits 1) is counted, and
// the others go on. p90 is the nearest rank: the ceil(0.9 n)-th of n sorted values.

import { spawnSync } from "node:child_process";
import { closeSync, cpSync, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { createChecker, type CheckedRecord } from "../../electron/main/invariants/checker";
import { Signal } from "../../web/vocabulary/signals.gen";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp, waitForExpression } from "../library/window_reading";
import { forEachJsonlLine } from "../library/trace_reading";
import { buildToolScript, writeSessionFile } from "../library/long_session_fixture";
import { backendPids } from "../library/process_lookup";
import {
  Network, Steps, createSession, editorWorkspace, exercise, extraSession, focusPane, setEditor, sessionApi, sleep, smallWorkspace, startStreams,
  type Ctx, type Session,
} from "../shakeout/lib/window_load";

const RUNS = Number(process.env.RUNS ?? 10);
const PANES = Number(process.env.PANES ?? 3);
const KINDS = (process.env.BASELINES ?? "quit-1w,quit-4w,w1-open").split(",");
const SESSION_TURNS = 2500;
const OPEN_BUDGET_MS = 120_000;
const CPU_SAMPLE_MS = 500;
const HOLD_MS = Number(process.env.HOLD_MS ?? 15_000);
const CALL_TRIALS = 20_000;
const TIMER_CALLS_PER_S = 4;
const RESULT_PREFIX = "RESULT ";

// ── statistics ────────────────────────────────────────────────────────────────────────────────────

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const p90 = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.ceil(0.9 * values.length) - 1];
const round = (value: number, places = 1): number => Math.round(value * 10 ** places) / 10 ** places;

// ── trace files ───────────────────────────────────────────────────────────────────────────────────

function latestBoot(state: string): string {
  const traces = join(state, "electron", "logs", "traces");
  return join(traces, readdirSync(traces).sort().pop() as string);
}

interface Stamped { wall: number; line: string; process: string; file: string }

/** Every record of the launch's latest boot with its `wall` time, in file order within each file. */
function stampedRecords(state: string): Stamped[] {
  const boot = latestBoot(state);
  const out: Stamped[] = [];
  for (const file of readdirSync(boot).filter((name) => name.endsWith(".jsonl"))) {
    const process = file === "server.jsonl" ? "server" : file === "main.jsonl" ? "main" : "window";
    forEachJsonlLine(join(boot, file), (line) => {
      const wall = /"wall":"([^"]+)"/.exec(line)?.[1];
      if (wall) out.push({ wall: Date.parse(wall), line, process, file });
    });
  }
  return out;
}

// ── main's CPU, read from outside ─────────────────────────────────────────────────────────────────

/** CPU seconds main has used so far, from `ps -o time=` (centisecond resolution: [[h:]m:]s.cc). */
function cpuSeconds(pid: number): number | null {
  const text = (spawnSync("ps", ["-p", String(pid), "-o", "time="], { encoding: "utf8" }).stdout || "").trim();
  if (!text) return null;
  return text.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

class CpuSampler {
  readonly samples: { at: number; cpu: number }[] = [];
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly pid: number) {}
  start(): void {
    const take = () => { const cpu = cpuSeconds(this.pid); if (cpu !== null) this.samples.push({ at: Date.now(), cpu }); };
    take();
    this.timer = setInterval(take, CPU_SAMPLE_MS);
  }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }
  /** Main's CPU seconds per wall second between the first sample at or after `since` and the last, and the span in seconds. */
  rate(since = 0): { cpuPerSecond: number; seconds: number; cpuSeconds: number } {
    const first = this.samples.find((sample) => sample.at >= since) ?? this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const seconds = (last.at - first.at) / 1000;
    return { cpuPerSecond: (last.cpu - first.cpu) / seconds, seconds, cpuSeconds: last.cpu - first.cpu };
  }
}

// ── the busy page ─────────────────────────────────────────────────────────────────────────────────

interface Win { no: number; page: Page; ctx: Ctx; sessions: string[]; extra: string | null }

async function adopt(app: ElectronApplication, page: Page, no: number, net: Network, steps: Steps): Promise<Win> {
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  await bw.evaluate((handle) => (handle as unknown as { setContentSize(width: number, height: number): void }).setContentSize(1512, 945));
  net.watch(page, new URL(page.url()).origin, no);
  // The window's requests run in its window host (cards 681 to 691), so Chromium's network carries none of them. The editor's watch stream
  // is one of them, and the step that waits for it reads the client boundary (lib/window_load.ts `Network.watchClient`): without this the
  // step threw "the client boundary ... is not watched" in every window of every run (sprint 708).
  await net.watchClient(page, no);
  // File > Save reaches the window main calls current; a gate's windows take no focus, so main's own send is aimed at this one.
  const save = () => bw.evaluate((handle) => { (handle as unknown as { webContents: { send(channel: string, payload: unknown): void } }).webContents.send("menu:save", null); });
  return { no, page, ctx: { win: page, net, steps, save, no }, sessions: [], extra: null };
}

async function openWindows(app: ElectronApplication, count: number, net: Network, steps: Steps): Promise<Win[]> {
  const wins = [await adopt(app, await app.firstWindow({ timeout: 30_000 }), 1, net, steps)];
  for (let no = 2; no <= count; no++) {
    const [page] = await Promise.all([
      app.waitForEvent("window", { timeout: 20_000 }),
      app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-new-window")?.click(); }),
    ]);
    wins.push(await adopt(app, page, no, net, steps));
  }
  return wins;
}

async function makeSessions(api: Session, wins: Win[]): Promise<void> {
  await Promise.all(wins.map(async (host) => {
    const roots = [editorWorkspace(`b${host.no}`), ...Array.from({ length: PANES - 1 }, (_, index) => smallWorkspace(`b${host.no}p${index + 2}`))];
    host.sessions = await Promise.all(roots.map((root, index) => createSession(api, `baselines-w${host.no}-p${index + 1}`, root, true)));
  }));
  wins[wins.length - 1].extra = await createSession(api, "baselines-extra", smallWorkspace("extra"), false);
}

interface QuitResult {
  kind: string; windows: number; exitMs: number; fullMs: number; stepsMissed: number; stepsTotal: number;
  /** Each step that missed its bound, by name, with the reason the step gave (sprint 708). */
  missed: { name: string; why: string }[];
  busySeconds: number; mainCpuPerSecond: number; mainCpuSeconds: number; holdCpuPerSecond: number;
  recordsChecked: number; serverRecords: number; recordsPerSecond: number; peakRecordsPerSecond: number;
  callUs: number; serverRecordUs: number; seeUsAll: number; readServerMsPerSecond: number; checkerMsPerSecond: number;
  invariantBroken: number;
}

/** What main did from `from` to `to`: records checked, and the cost of readServerRecords and of `see`, rebuilt from outside. */
function mainLoad(launch: Launch, from: number, to: number): Omit<QuitResult, "kind" | "windows" | "exitMs" | "fullMs" | "stepsMissed" | "stepsTotal" | "missed" | "busySeconds" | "mainCpuPerSecond" | "mainCpuSeconds" | "holdCpuPerSecond" | "invariantBroken"> {
  const records = stampedRecords(launch.state).sort((a, b) => a.wall - b.wall);
  const inside = records.filter((rec) => rec.wall >= from && rec.wall <= to);
  const seconds = (to - from) / 1000;
  const perSecond = new Map<number, number>();
  for (const rec of inside) perSecond.set(Math.floor(rec.wall / 1000), (perSecond.get(Math.floor(rec.wall / 1000)) ?? 0) + 1);
  // Each record main writes or receives goes through checkRecord, which calls readServerRecords first; server records do not.
  const serverIn = inside.filter((rec) => rec.process === "server").length;
  const callsPerSecond = TIMER_CALLS_PER_S + (inside.length - serverIn) / seconds;
  // The early-return path of readServerRecords: open, fstat, size <= offset, close.
  const server = join(latestBoot(launch.state), "server.jsonl");
  const t0 = performance.now();
  for (let trial = 0; trial < CALL_TRIALS; trial++) { const fd = openSync(server, "r"); fstatSync(fd); closeSync(fd); }
  const callUs = ((performance.now() - t0) * 1000) / CALL_TRIALS;
  // Parse and `see` over the run's own records, server's alone and all, in wall order.
  const checker = createChecker();
  let serverUs = 0;
  let serverCount = 0;
  let allUs = 0;
  for (const rec of records) {
    const start = performance.now();
    const parsed = JSON.parse(rec.line) as CheckedRecord;
    checker.see(parsed);
    const us = (performance.now() - start) * 1000;
    allUs += us;
    if (rec.process === "server") { serverUs += us; serverCount++; }
  }
  const serverRecordUs = serverCount ? serverUs / serverCount : 0;
  const seeUsAll = records.length ? allUs / records.length : 0;
  return {
    recordsChecked: inside.length, serverRecords: serverIn, recordsPerSecond: inside.length / seconds,
    peakRecordsPerSecond: Math.max(0, ...perSecond.values()),
    callUs, serverRecordUs, seeUsAll,
    readServerMsPerSecond: (callsPerSecond * callUs + (serverIn / seconds) * serverRecordUs) / 1000,
    checkerMsPerSecond: ((inside.length / seconds) * seeUsAll) / 1000,
  };
}

async function quitRun(count: number): Promise<QuitResult> {
  const launch = launchArgs();
  const net = new Network();
  const steps = new Steps();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let result: QuitResult | null = null;
  try {
    const wins = await openWindows(app, count, net, steps);
    const api = sessionApi(new URL(wins[0].page.url()).origin);
    await makeSessions(api, wins);
    const sampler = new CpuSampler(app.process().pid as number);
    const busyFrom = Date.now();
    sampler.start();
    await Promise.all(wins.map((host) => startStreams(host.page, api, steps, host.sessions, `w${host.no} `)));
    const spaces = await Promise.all(wins.map(async (host) => (await host.page.evaluate<{ workspacePath: string | null } | null>("(function () { var c = window.__vm.get(1); return c ? { workspacePath: c.snapshot().workspacePath } : null; })()"))?.workspacePath ?? ""));
    await Promise.all(wins.map((host, index) => exercise(host.ctx, { root: spaces[index], session: host.sessions[0], pane: 1, label: `w${host.no}` })));
    const last = wins[wins.length - 1];
    await extraSession(last.page, steps, last.extra as string, PANES + 1, `w${last.no} `);
    // A pane with the editor open again, as a person leaves a window, so the quit meets its watch stream.
    await Promise.all(wins.map(async (host) => { await focusPane(host.page, 1).catch(() => undefined); await setEditor(host.page, true, 5_000).catch(() => undefined); }));
    // The load stays up for HOLD_MS (streams still ticking, editors open), so main's rates are read over more than the setup.
    const holdFrom = Date.now();
    await sleep(HOLD_MS);
    const busyTo = Date.now();
    sampler.stop();
    const cpu = sampler.rate();
    const hold = sampler.rate(holdFrom);

    const exited = new Promise<void>((resolve) => app.process().once("exit", () => resolve()));
    const started = Date.now();
    await app.evaluate(({ app: electronApp }) => { electronApp.quit(); });
    await exited;
    const exitMs = Date.now() - started;
    for (let tick = 0; tick < 100 && backendPids(launch.state).length > 0; tick++) await sleep(100);
    const fullMs = Date.now() - started;

    const boot = latestBoot(launch.state);
    let broken = 0;
    forEachJsonlLine(join(boot, "main.jsonl"), (line) => { if (line.includes(`"${String(Signal.INVARIANT_BROKEN)}"`)) broken++; });
    result = {
      kind: `quit-${count}w`, windows: count, exitMs, fullMs, stepsMissed: steps.verdicts.filter((v) => !v.ok).length, stepsTotal: steps.verdicts.length,
      missed: steps.verdicts.filter((v) => !v.ok).map((v) => ({ name: v.name, why: v.why })),
      busySeconds: cpu.seconds, mainCpuPerSecond: cpu.cpuPerSecond, mainCpuSeconds: cpu.cpuSeconds, holdCpuPerSecond: hold.cpuPerSecond,
      ...mainLoad(launch, busyFrom, busyTo), invariantBroken: broken,
    };
  } finally {
    await app.close().catch(() => undefined);
    // The result is printed before cleanup: cleanup exits 1 when the launch broke a rule of the vocabulary.
    if (result) console.log(RESULT_PREFIX + JSON.stringify(result));
    launch.cleanup({ keep: false });
  }
  return result;
}

// ── the W1 gate's record, and opening it ──────────────────────────────────────────────────────────

/** Builds the gate's record once and keeps the launch's folders: its `sessions/` is what each run opens. */
async function w1Build(): Promise<void> {
  const launch = launchArgs();
  const file = join(launch.state, "long-session.jsonl");
  writeSessionFile(file, SESSION_TURNS);
  const { workspace, script } = buildToolScript(launch.state);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let sessionId = "";
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    const base = `http://127.0.0.1:${new URL(win.url()).port}`;
    const post = (path: string, body: unknown) => fetch(base + path, { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const made = await post("/api/session", { driver: "deterministic", workspace, make_repository: false, continue_from: { tool: "claude_code", path: file }, driver_params: { script } });
    if (!made.ok) throw new Error(`POST /api/session: HTTP ${made.status} ${await made.text()}`);
    sessionId = ((await made.json()) as { session_id: string }).session_id;
    await win.evaluate(`(function () { var vm = window.__vm; return (vm.get(1) || vm.spawn(1)).attachExisting(${JSON.stringify(sessionId)}); })()`);
    await waitForExpression(win, `window.__vm.get(1).snapshot().sessionId === ${JSON.stringify(sessionId)}`, { timeout: 30_000 });
    void post(`/api/session/${sessionId}/turn`, { text: "run the script" }).catch(() => undefined);
    const deadline = Date.now() + 300_000;
    for (;;) {
      await sleep(2000);
      const body = await fetch(`${base}/api/session/${sessionId}`, { headers: { Origin: base } }).then((r) => r.json() as Promise<{ status?: string }>).catch(() => null);
      if (body?.status === "parked" || body?.status === "ended") break;
      if (Date.now() > deadline) throw new Error("the build turn did not park in 300 s");
    }
  } finally {
    await app.close().catch(() => undefined);
  }
  const manifest = JSON.parse(readFileSync(join(launch.state, "sessions", readdirSync(join(launch.state, "sessions")).find((d) => d.startsWith("s_")) as string, "record", "manifest.json"), "utf8")) as { hot_segment: string };
  const segment = join(launch.state, "sessions", readdirSync(join(launch.state, "sessions")).find((d) => d.startsWith("s_")) as string, "record", manifest.hot_segment);
  let envelopes = 0;
  forEachJsonlLine(segment, () => { envelopes++; });
  launch.cleanup({ keep: true });
  console.log(RESULT_PREFIX + JSON.stringify({ kind: "w1-build", state: launch.state, sessionId, envelopes, segmentBytes: statSync(segment).size }));
}

/** Reads the new complete lines of one file since `offset`; a cut-short last line waits for the next read. */
function newLines(file: string, tail: { offset: number; rest: string }): string[] {
  const size = statSync(file).size;
  if (size <= tail.offset) return [];
  const fd = openSync(file, "r");
  const chunk = Buffer.alloc(size - tail.offset);
  readSync(fd, chunk, 0, chunk.length, tail.offset);
  closeSync(fd);
  tail.offset = size;
  const text = tail.rest + chunk.toString("utf8");
  const parts = text.split("\n");
  tail.rest = parts.pop() as string;
  return parts;
}

interface Scrolled { atMs: number; atBottom: boolean; following: boolean; pinned: boolean; cause: string }

/** What the window's trace and the page held when the open ended (sprint 708): the record the window drew from, read from the window's own
 *  trace after the app closed, and the page's state read before it closed. A run that draws no last row keeps this and its launch folders. */
interface OpenEvidence {
  /** Envelopes the window folded (the sum of STREAM_BATCH_FOLDED counts) against the record's envelopes. */
  folded: number;
  rowsDrawn: number; maxDrawnSeq: number | null;
  traceLost: number;
  scrolled: Scrolled[];
  page: Record<string, unknown> | null;
}

interface OpenResult {
  kind: "w1-open"; envelopes: number; firstRowMs: number | null; lastRowMs: number | null; detectedMs: number | null; workingSetMb: number | null;
  rendererGone: number; crashed: boolean; invariantBroken: number; evidence: OpenEvidence | null; kept: string | null;
  /** The wall time the link was followed (the origin of `evidence.scrolled[].atMs`) and the page's state when the wait ended. */
  startedAt: number; pageAtEnd: Record<string, unknown> | null;
}

/** Follows the window traces of one boot for the TRANSCRIPT_ROW_DRAWN records of the opened session, by their `wall`. */
class RowWatch {
  firstWall: number | null = null;
  lastWall: number | null = null;
  detectedAt: number | null = null;
  private readonly tails = new Map<string, { offset: number; rest: string }>();
  constructor(private readonly boot: string, private readonly lastSeq: number) {}

  poll(): void {
    for (const name of readdirSync(this.boot).filter((file) => /^window-\d+\.jsonl$/.test(file))) {
      const tail = this.tails.get(name) ?? { offset: 0, rest: "" };
      this.tails.set(name, tail);
      newLines(join(this.boot, name), tail).forEach((line) => this.see(line));
    }
  }
  private see(line: string): void {
    if (!line.includes(`"${String(Signal.TRANSCRIPT_ROW_DRAWN)}"`)) return;
    const rec = JSON.parse(line) as { wall: string; payload: { seq: number | null } };
    const wall = Date.parse(rec.wall);
    this.firstWall ??= wall;
    if (this.lastWall === null && (rec.payload.seq ?? -1) >= this.lastSeq) { this.lastWall = wall; this.detectedAt = Date.now(); }
  }
}

/** The renderer's working set in KB, as the gate reads it: main's own metrics for the first window's process. */
const workingSetKb = (app: ElectronApplication): Promise<number | null> => app.evaluate(({ app: electronApp, BrowserWindow }) => {
  const pid = BrowserWindow.getAllWindows()[0]?.webContents.getOSProcessId() ?? -1;
  return electronApp.getAppMetrics().find((proc) => proc.pid === pid)?.memory.workingSetSize ?? null;
}).catch(() => null);

/** How many records of `tag` the boot's traces hold, and how many INVARIANT_BROKEN main's holds. */
function countTags(boot: string, tag: Signal): { tagged: number; broken: number } {
  const counts = { tagged: 0, broken: 0 };
  for (const name of readdirSync(boot).filter((file) => file.endsWith(".jsonl"))) {
    forEachJsonlLine(join(boot, name), (line) => {
      if (line.includes(`"${String(tag)}"`)) counts.tagged++;
      if (name === "main.jsonl" && line.includes(`"${String(Signal.INVARIANT_BROKEN)}"`)) counts.broken++;
    });
  }
  return counts;
}

/** The pane's state and its transcript scroller as the page holds them: how many envelopes and rows it has, where the scroller sits, how many
 *  rows are mounted and how tall the spacer under them is (web/reveal/transcript/Transcript.tsx windows the rows). */
const PAGE_STATE = `(function () {
  var c = window.__vm && window.__vm.get(1);
  var s = c ? c.snapshot() : null;
  var best = null;
  Array.prototype.forEach.call(document.querySelectorAll('[data-pane="1"] *'), function (e) {
    var o = getComputedStyle(e).overflowY;
    if ((o === 'auto' || o === 'scroll') && e.clientHeight > 0 && (!best || e.scrollHeight > best.scrollHeight)) best = e;
  });
  var bottom = document.querySelector('[data-pane="1"] [data-windowing-spacer="bottom"]');
  var raw = s ? s.rawEnvelopes : [];
  return {
    connection: s ? s.connection : null, transcriptRows: s ? s.transcript.length : null, rawEnvelopes: s ? raw.length : null,
    lastRawSeq: raw.length ? raw[raw.length - 1].seq : null,
    scroller: best ? { top: best.scrollTop, height: best.scrollHeight, client: best.clientHeight, fromBottom: best.scrollHeight - best.scrollTop - best.clientHeight } : null,
    mountedRows: bottom && bottom.parentElement ? bottom.parentElement.children.length : null,
    bottomSpacer: bottom ? bottom.style.height : null
  };
})()`;

const pageState = (page: Page): Promise<Record<string, unknown> | null> =>
  Promise.race([page.evaluate<Record<string, unknown>>(PAGE_STATE), sleep(10_000).then(() => null)]).catch(() => null);

/** The window's own trace of one boot, read once the app has closed: what it drew and how it scrolled, by `wall` from `t0`. */
function openEvidence(boot: string, t0: number, page: Record<string, unknown> | null): OpenEvidence {
  const evidence: OpenEvidence = { folded: 0, rowsDrawn: 0, maxDrawnSeq: null, traceLost: 0, scrolled: [], page };
  for (const name of readdirSync(boot).filter((file) => /^window-\d+\.jsonl$/.test(file))) {
    forEachJsonlLine(join(boot, name), (line) => {
      const rec = JSON.parse(line) as { name: Signal; wall: string; payload: Record<string, unknown> };
      if (rec.name === Signal.STREAM_BATCH_FOLDED) evidence.folded += Number(rec.payload.count ?? 0);
      else if (rec.name === Signal.TRACE_LOST) evidence.traceLost += Number(rec.payload.count ?? 0);
      else if (rec.name === Signal.TRANSCRIPT_ROW_DRAWN) {
        evidence.rowsDrawn++;
        if (typeof rec.payload.seq === "number") evidence.maxDrawnSeq = Math.max(evidence.maxDrawnSeq ?? -1, rec.payload.seq);
      } else if (rec.name === Signal.TRANSCRIPT_SCROLLED) {
        evidence.scrolled.push({ atMs: Date.parse(rec.wall) - t0, atBottom: rec.payload.at_bottom === true, following: rec.payload.following === true, pinned: rec.payload.pinned === true, cause: String(rec.payload.cause) });
      }
    });
  }
  return evidence;
}

/** Opens the session from its link, as the gate does, and waits for the last row, the page's death or the budget. */
async function openAndWatch(app: ElectronApplication, page: Page, boot: string, sessionId: string, envelopes: number): Promise<OpenResult> {
  let crashed = false;
  page.on("crash", () => { crashed = true; });
  const watch = new RowWatch(boot, envelopes - 500);
  let peakKb: number | null = null;
  let nextMetrics = 0;
  const t0 = Date.now();
  await app.evaluate((electron, link) => electron.app.emit("open-url", { preventDefault: Boolean }, link), `substrate://session/${sessionId}`);
  while (Date.now() - t0 < OPEN_BUDGET_MS && !crashed && watch.lastWall === null) {
    await sleep(250);
    watch.poll();
    if (Date.now() < nextMetrics) continue;
    nextMetrics = Date.now() + 2000;
    peakKb = Math.max(peakKb ?? 0, (await workingSetKb(app)) ?? 0) || null;
  }
  const counted = countTags(boot, Signal.RENDERER_GONE);
  const since = (wall: number | null) => (wall === null ? null : wall - t0);
  const pageAtEnd = crashed ? null : await pageState(page);
  return {
    kind: "w1-open", envelopes, firstRowMs: since(watch.firstWall), lastRowMs: since(watch.lastWall), detectedMs: since(watch.detectedAt),
    workingSetMb: peakKb === null ? null : peakKb / 1024, rendererGone: counted.tagged, crashed, invariantBroken: counted.broken,
    evidence: null, kept: null, startedAt: t0, pageAtEnd,
  };
}

function w1Open(from: string, sessionId: string, envelopes: number): Promise<OpenResult> {
  const launch = launchArgs();
  cpSync(join(from, "sessions"), join(launch.state, "sessions"), { recursive: true });
  return electron.launch({ ...launch.options, timeout: 30_000 }).then(async (app) => {
    let result: OpenResult | null = null;
    try {
      const page = await app.firstWindow({ timeout: 30_000 });
      await waitForApp(page);
      result = await openAndWatch(app, page, latestBoot(launch.state), sessionId, envelopes);
    } finally {
      await app.close().catch(() => undefined);
      if (result) {
        // The window's trace is complete once the app has closed. A run that drew no last row keeps its launch folders (sprint 708), so its
        // trace can be read with scripts/read_trace.py afterwards; the evidence is printed either way.
        result.evidence = openEvidence(latestBoot(launch.state), result.startedAt, result.pageAtEnd);
        result.kept = result.lastRowMs === null ? launch.state : null;
        console.log(RESULT_PREFIX + JSON.stringify(result));
      }
      launch.cleanup({ keep: result?.lastRowMs === null });
    }
    return result;
  });
}

// ── the driver: one child process per measurement ─────────────────────────────────────────────────

function child(args: string[], timeoutMs: number): { result: Record<string, unknown> | null; code: number | null; tail: string } {
  const run = spawnSync(process.execPath, ["--import", "tsx", __filename, "--one", ...args], { encoding: "utf8", timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024, env: process.env });
  const line = (run.stdout || "").split("\n").find((entry) => entry.startsWith(RESULT_PREFIX));
  return { result: line ? (JSON.parse(line.slice(RESULT_PREFIX.length)) as Record<string, unknown>) : null, code: run.status, tail: `${run.stdout || ""}${run.stderr || ""}`.split("\n").slice(-12).join("\n") };
}

const git = (...args: string[]) => (spawnSync("git", args, { encoding: "utf8" }).stdout || "").trim();

function describeMachine(): void {
  const sysctl = (key: string) => (spawnSync("sysctl", ["-n", key], { encoding: "utf8" }).stdout || "").trim();
  const dirty = git("status", "--porcelain", "--untracked-files=no").split("\n").filter(Boolean).length;
  const others = (spawnSync("ps", ["-axo", "command="], { encoding: "utf8" }).stdout || "").split("\n").filter((line) => /\/Contents\/MacOS\/(Substrate|Electron)/.test(line) && !line.includes("Helper")).length;
  console.log(`connection_baselines: machine ${sysctl("machdep.cpu.brand_string")}, ${cpus().length} cores, ${round(totalmem() / 2 ** 30, 0)} GiB, macOS ${(spawnSync("sw_vers", ["-productVersion"], { encoding: "utf8" }).stdout || "").trim()}, node ${process.version}`);
  console.log(`connection_baselines: commit ${git("rev-parse", "--short=12", "HEAD")} (${git("rev-parse", "--abbrev-ref", "HEAD")}), ${dirty} modified tracked file(s); ${others} other Substrate or Electron main process(es) running; ${RUNS} run(s) each, ${PANES} panes per window; ${new Date().toISOString()}`);
}

const stat = (values: number[], places = 1) => `median ${round(median(values), places)}, p90 ${round(p90(values), places)} (n=${values.length})`;

function reportQuit(kind: string, runs: QuitResult[]): void {
  console.log(`\n== ${kind}: ⌘Q on a busy page ==`);
  console.log(`  quit to backend gone (ms): ${stat(runs.map((r) => r.fullMs), 0)}; to process exit (ms): ${stat(runs.map((r) => r.exitMs), 0)}; all runs fullMs: ${runs.map((r) => r.fullMs).join(" ")}`);
  console.log(`  steps missed under the busy load: ${runs.map((r) => `${r.stepsMissed}/${r.stepsTotal}`).join(" ")}; INVARIANT_BROKEN in main.jsonl: ${runs.map((r) => r.invariantBroken).join(" ")}`);
  // A missed step is named, with its reason, in every run it missed (sprint 708): a count says nothing of which step cannot succeed.
  runs.forEach((r, index) => r.missed.forEach((m) => console.log(`    run ${index + 1} MISSED "${m.name}": ${m.why}`)));
  console.log(`  main's CPU, seconds per second over ${stat(runs.map((r) => r.busySeconds), 0)} s of load: ${stat(runs.map((r) => r.mainCpuPerSecond), 3)}; over the last ${HOLD_MS / 1000} s alone: ${stat(runs.map((r) => r.holdCpuPerSecond), 3)}`);
  console.log(`  records main checked per second: ${stat(runs.map((r) => r.recordsPerSecond))}; peak in one second: ${stat(runs.map((r) => r.peakRecordsPerSecond), 0)}; of them server records: ${runs.map((r) => r.serverRecords).join(" ")} per run`);
  console.log(`  readServerRecords rebuilt, ms per second of load: ${stat(runs.map((r) => r.readServerMsPerSecond), 3)}; one early-return call, µs: ${stat(runs.map((r) => r.callUs))}; parse+see per server record, µs: ${stat(runs.map((r) => r.serverRecordUs))}`);
  console.log(`  checker (see) over every record checked, ms per second: ${stat(runs.map((r) => r.checkerMsPerSecond), 3)}; parse+see per record, µs: ${stat(runs.map((r) => r.seeUsAll))}`);
}

function reportOpen(runs: OpenResult[], build: { envelopes: number; segmentBytes: number }): void {
  const drawn = runs.filter((r) => r.lastRowMs !== null);
  console.log(`\n== w1-open: the W1 gate's record, ${build.envelopes} envelopes, ${round(build.segmentBytes / 2 ** 20)} MiB hot segment ==`);
  console.log(`  last row drawn, ms from the link: ${drawn.length ? stat(drawn.map((r) => r.lastRowMs as number), 0) : "no run drew it"}; ${drawn.length} of ${runs.length} runs drew it; all: ${runs.map((r) => r.lastRowMs ?? "none").join(" ")}`);
  const first = runs.filter((r) => r.firstRowMs !== null);
  console.log(`  first row drawn, ms: ${first.length ? stat(first.map((r) => r.firstRowMs as number), 0) : "none"}; detected by polling, ms: ${drawn.length ? stat(drawn.map((r) => r.detectedMs as number), 0) : "none"}`);
  // What each run's window drew and how it scrolled (sprint 708). A run with no last row prints all of it, and names the folder it kept.
  runs.forEach((r, index) => {
    const e = r.evidence;
    if (!e) return;
    const dropped = e.scrolled.filter((x) => !x.following).length;
    console.log(`  run ${index + 1}: folded ${e.folded} of ${r.envelopes} envelopes; ${e.rowsDrawn} rows drawn, highest seq ${e.maxDrawnSeq}; TRACE_LOST ${e.traceLost}; ${e.scrolled.length} TRANSCRIPT_SCROLLED, ${dropped} not following`);
    if (r.lastRowMs !== null) return;
    console.log(`    NO LAST ROW: page at the end ${JSON.stringify(e.page)}; kept ${r.kept}`);
    e.scrolled.slice(-40).forEach((x) => console.log(`    scrolled +${x.atMs} ms ${x.cause}: at_bottom ${x.atBottom} following ${x.following} pinned ${x.pinned}`));
  });
  const memory = runs.filter((r) => r.workingSetMb !== null);
  console.log(`  renderer working set, MB (budget 1536): ${memory.length ? stat(memory.map((r) => r.workingSetMb as number), 0) : "none"}; RENDERER_GONE per run: ${runs.map((r) => r.rendererGone).join(" ")}; page crashed: ${runs.filter((r) => r.crashed).length}; INVARIANT_BROKEN: ${runs.map((r) => r.invariantBroken).join(" ")}`);
}

function driver(): number {
  describeMachine();
  let failures = 0;
  const gather = <T>(label: string, args: string[], timeoutMs: number): T[] => {
    const out: T[] = [];
    for (let run = 1; run <= RUNS; run++) {
      const got = child(args, timeoutMs);
      if (got.result) out.push(got.result as T);
      console.log(`connection_baselines: ${label} run ${run}/${RUNS}: ${got.result ? "measured" : "NO RESULT"}, child exit ${got.code}`);
      if (!got.result) { failures++; console.error(got.tail); }
    }
    return out;
  };
  for (const kind of KINDS.filter((k) => k.startsWith("quit-"))) {
    reportQuit(kind, gather<QuitResult>(kind, ["quit", kind.replace(/\D/g, "")], 600_000));
  }
  if (KINDS.includes("w1-open")) {
    const built = child(["w1build"], 900_000);
    if (!built.result) { console.error(built.tail); return 2; }
    const record = built.result as unknown as { state: string; sessionId: string; envelopes: number; segmentBytes: number };
    console.log(`connection_baselines: w1 record built: session ${record.sessionId}, ${record.envelopes} envelopes`);
    reportOpen(gather<OpenResult>("w1-open", ["w1open", record.state, record.sessionId, String(record.envelopes)], 300_000), record);
  }
  console.log(`\nconnection_baselines: ${failures === 0 ? "every run measured" : `${failures} run(s) had no result`}`);
  return failures === 0 ? 0 : 1;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] !== "--one") { process.exit(driver()); }
  const [, mode, ...rest] = args;
  if (mode === "quit") await quitRun(Number(rest[0]));
  else if (mode === "w1build") await w1Build();
  else if (mode === "w1open") await w1Open(rest[0], rest[1], Number(rest[2]));
  else throw new Error(`unknown mode ${String(mode)}`);
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(2); });
