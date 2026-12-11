// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The main-stays-free gate (sprint 666; connection-architecture refactor, stage 1). Main handles input, window moves
// and ⌘Q, and today also reads the daemon's server.jsonl with synchronous calls every 250 ms and before each record it
// checks (electron/main.ts:145-171), and receives, writes and checks every window signal (:339-354). The design paper's
// stage 8 moves that work to the service host. This gate measures whether main stays free while that work grows.
//
// What it drives: WINDOWS windows (default 4) of PANES session panes each (default 3), every pane's session running a
// turn that prints STREAM_PER_S lines a second (window signals; the default, 5, is card 658's pace, a line every 0.2 s, so
// the quit below compares with 658's), the page loaded as lib/window_load.ts loads it. Then a
// flood of real requests from a separate process (a Node client, so this process's event loop is not the one measured):
// WORKERS concurrent GETs of the daemon's /bytes route on a session's workspace. Each is a real request, and the daemon
// writes one FILE_BYTES_READ record to server.jsonl per answer (daemon/workspace/routes_read.py `session_bytes`), so server.jsonl grows by the
// daemon's own tracing and nothing here writes to it. The flood runs until server.jsonl passes TRACE_MB (default 50),
// then HOLD_S seconds more.
//
// How main's delay is measured, from outside main (the card changes no app code): the round trip of a no-op
// `app.evaluate(() => 0)` through the Electron app handle Playwright holds. The call is answered by main's event loop, so
// a loop blocked for D ms delays the answer by about D ms. A sample starts every 100 ms (never overlapping the last; a
// sample that overran starts the next at once). Every sample records how late it started against its schedule (this
// process's own lag, which would show a gate that cannot keep its own clock) and the daemon's server.jsonl size when it
// was taken. Beside it, once, a `perf_hooks.monitorEventLoopDelay` histogram is created in main through the same handle
// and read every second: it reports the loop's own delay (10 ms timer resolution), and it is the check that the round trip
// and the loop agree. A second probe every 500 ms moves window 1 by one point and waits for the page's next animation
// frame: the time from a window move to the next frame, with main's loop in the path of the move.
//
// Bounds (card 666): main's round-trip p99 under P99_BOUND (50 ms), no sample over MAX_BOUND (200 ms), over every sample
// taken while the flood runs and server.jsonl is growing or past TRACE_MB; the quit (app.quit(), the call card 658
// times) in the same launch, after the trace holds TRACE_MB: main's share of it within MAIN_QUIT_BOUND (1000 ms). The
// share is the quit's total minus the backend's own shutdown (APP_QUIT_REQUESTED to SERVER_EXITED in main's trace): card
// 658's 2507 ms (four-window p90) is a total, and the daemon's part of it varied from 1256 to 2519 ms between two launches
// of this same load, so the total is reported against 2507 and not judged.
//
// A request held fails it too (sprint 707: no answer at the end, or ended by its deadline; the tracker of lib/window_load.ts reads each
// window's requests, and `LOAD_PLANT_HANG=1` holds one route). The flood's own requests are the gate's, from another process, and not read.
// Exit codes: 0 every bound holds; 1 a bound broke; 2 the load could not be made (server.jsonl never reached TRACE_MB, a
// window never opened). RAMP=1 raises WORKERS through RAMP_STEPS, STAGE_S seconds each, and reports each stage instead of
// asserting (exit 0 when it ran): it is how the load at which a bound breaks is found. SHAKEOUT_APP=<Substrate.app> runs
// the bundle.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { closeSync, fstatSync, openSync, readSync, readdirSync, statSync } from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type JSHandle, type Page } from "playwright";
import { forEachJsonlLine } from "../library/trace_reading";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import {
  Network, Steps, createSession, heldRequests, plantHang, quit, sessionApi, sleep, smallWorkspace, startStreams, type HangPlant, type Session,
} from "./lib/window_load";
const net = new Network();

const WINDOWS = Number(process.env.WINDOWS ?? 4);
const PANES = Number(process.env.PANES ?? 3);
const STREAM_PER_S = Number(process.env.STREAM_PER_S ?? 5);
const WORKERS = Number(process.env.WORKERS ?? 8);
const TRACE_MB = Number(process.env.TRACE_MB ?? 50);
const HOLD_S = Number(process.env.HOLD_S ?? 15);
const FLOOD_MAX_S = Number(process.env.FLOOD_MAX_S ?? 2400);
const RAMP = process.env.RAMP === "1";
const RAMP_STEPS = (process.env.RAMP_STEPS ?? "1,2,4,8,16,32,64").split(",").map(Number);
const STAGE_S = Number(process.env.STAGE_S ?? 20);
const IDLE_S = Number(process.env.IDLE_S ?? 6);
const STREAMS_S = Number(process.env.STREAMS_S ?? 12);

const SAMPLE_MS = 100;
const FRAME_MS = 500;
const P99_BOUND = 50;
const MAX_BOUND = 200;
const QUIT_BOUND = 2507;
const MAIN_QUIT_BOUND = Number(process.env.MAIN_QUIT_BOUND ?? 1000);
const TRACE_BYTES = TRACE_MB * 1024 * 1024;

// ── the flood: one child process of this script ───────────────────────────────────────────────────

/** `--flood <origin> <session> <workers>`: GET /bytes in a loop on `workers` keep-alive connections until killed.
 *  Prints `FLOOD <answered> <refused>` every second; the parent reads the request rate from it. */
function floodChild(origin: string, session: string, workers: number): void {
  const url = new URL(origin);
  const agent = new http.Agent({ keepAlive: true, maxSockets: workers });
  const path = `/api/session/${session}/bytes?path=note.txt&offset=0&length=16`;
  let answered = 0;
  let refused = 0;
  const one = () => new Promise<void>((resolve) => {
    const req = http.get({ host: url.hostname, port: url.port, path, agent, headers: { Origin: origin } }, (res) => {
      res.resume();
      res.on("end", () => { if (res.statusCode === 200) answered++; else refused++; resolve(); });
      res.on("error", () => { refused++; resolve(); });
    });
    req.on("error", () => { refused++; resolve(); });
  });
  for (let worker = 0; worker < workers; worker++) void (async () => { for (;;) await one(); })();
  setInterval(() => console.log(`FLOOD ${answered} ${refused}`), 1000);
  process.on("SIGTERM", () => process.exit(0));
}

class Flood {
  answered = 0;
  refused = 0;
  private child: ChildProcess | null = null;
  start(origin: string, session: string, workers: number): void {
    this.child = spawn(process.execPath, ["--import", "tsx", __filename, "--flood", origin, session, String(workers)], { stdio: ["ignore", "pipe", "inherit"] });
    let buffer = "";
    this.child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\n");
      buffer = lines.pop() as string;
      for (const line of lines) {
        const m = /^FLOOD (\d+) (\d+)$/.exec(line);
        if (m) { this.answered = Number(m[1]); this.refused = Number(m[2]); }
      }
    });
  }
  async stop(): Promise<{ answered: number; refused: number }> {
    const done = { answered: this.answered, refused: this.refused };
    if (this.child) {
      const gone = new Promise<void>((resolve) => this.child?.once("exit", () => resolve()));
      this.child.kill("SIGTERM");
      await gone;
    }
    this.child = null;
    this.answered = 0;
    this.refused = 0;
    return done;
  }
}

// ── statistics ────────────────────────────────────────────────────────────────────────────────────

const nearest = (sorted: number[], q: number): number => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : NaN);
const round = (value: number, places = 1): number => Math.round(value * 10 ** places) / 10 ** places;
const fmt = (value: number, places = 1): string => (Number.isFinite(value) ? String(round(value, places)) : "n/a");

interface Dist { n: number; p50: number; p99: number; max: number }
function dist(values: number[]): Dist {
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, p50: nearest(sorted, 0.5), p99: nearest(sorted, 0.99), max: sorted.length ? sorted[sorted.length - 1] : NaN };
}
const showDist = (d: Dist): string => `n=${d.n} p50 ${fmt(d.p50)} p99 ${fmt(d.p99)} max ${fmt(d.max)} ms`;

// ── the probes ────────────────────────────────────────────────────────────────────────────────────

interface Sample { at: number; late: number; rtt: number; size: number; phase: string }

/** The round trip of a no-op through the Electron app handle, every SAMPLE_MS. */
class LoopProbe {
  readonly samples: Sample[] = [];
  phase = "idle";
  private stopped = false;
  private done: Promise<void> = Promise.resolve();
  constructor(private readonly app: ElectronApplication, private readonly t0: number, private readonly serverSize: () => number) {}
  start(): void {
    this.done = (async () => {
      let next = performance.now();
      while (!this.stopped) {
        const wait = next - performance.now();
        if (wait > 0) await sleep(wait);
        const started = performance.now();
        const late = Math.max(0, started - next);
        await this.app.evaluate(() => 0).catch(() => undefined);
        const rtt = performance.now() - started;
        this.samples.push({ at: started - this.t0, late, rtt, size: this.serverSize(), phase: this.phase });
        next = Math.max(next + SAMPLE_MS, performance.now());
      }
    })();
  }
  async stop(): Promise<void> { this.stopped = true; await this.done; }
}

/** A `monitorEventLoopDelay` histogram made in main through the app handle, read and reset every second. */
class HistProbe {
  readonly reads: { phase: string; p99: number; max: number; mean: number }[] = [];
  phase = "idle";
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly app: ElectronApplication) {}
  async start(): Promise<boolean> {
    const made = await this.app.evaluate(() => {
      const scope = globalThis as unknown as { __mainFreeHist?: unknown; process: { mainModule?: { require(name: string): unknown } } };
      const req = (typeof require === "function" ? require : scope.process.mainModule?.require.bind(scope.process.mainModule)) as ((name: string) => { monitorEventLoopDelay(o: { resolution: number }): { enable(): void } }) | undefined;
      if (!req) return false;
      const hist = req("node:perf_hooks").monitorEventLoopDelay({ resolution: 10 });
      hist.enable();
      scope.__mainFreeHist = hist;
      return true;
    }).catch(() => false);
    if (!made) return false;
    this.timer = setInterval(() => { void this.read(); }, 1000);
    return true;
  }
  private async read(): Promise<void> {
    const got = await this.app.evaluate(() => {
      const hist = (globalThis as unknown as { __mainFreeHist?: { percentile(p: number): number; max: number; mean: number; reset(): void } }).__mainFreeHist;
      if (!hist) return null;
      const out = { p99: hist.percentile(99) / 1e6, max: hist.max / 1e6, mean: hist.mean / 1e6 };
      hist.reset();
      return out;
    }).catch(() => null);
    if (got) this.reads.push({ phase: this.phase, ...got });
  }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }
}

/** Moves the window by a point and waits for the page's next animation frame. */
class FrameProbe {
  readonly times: { ms: number; phase: string }[] = [];
  phase = "idle";
  private stopped = false;
  private done: Promise<void> = Promise.resolve();
  constructor(private readonly page: Page, private readonly bw: JSHandle) {}
  start(): void {
    this.done = (async () => {
      let dx = 1;
      while (!this.stopped) {
        await sleep(FRAME_MS);
        const started = performance.now();
        const ok = await this.bw.evaluate((handle, step) => { const win = handle as unknown as { getPosition(): number[]; setPosition(x: number, y: number): void }; const [x, y] = win.getPosition(); win.setPosition(x + step, y); return true; }, dx)
          .then(() => this.page.evaluate(() => new Promise<boolean>((resolve) => requestAnimationFrame(() => resolve(true)))))
          .catch(() => false);
        dx = -dx;
        if (ok) this.times.push({ ms: performance.now() - started, phase: this.phase });
      }
    })();
  }
  async stop(): Promise<void> { this.stopped = true; await this.done; }
}

// ── the trace folder ──────────────────────────────────────────────────────────────────────────────

function latestBoot(state: string): string {
  const traces = join(state, "electron", "logs", "traces");
  return join(traces, readdirSync(traces).sort().pop() as string);
}

/** Counts the records (newlines) appended to each trace file, reading only the new bytes. */
class TraceCount {
  readonly counts = { server: 0, window: 0, main: 0 };
  private readonly offsets = new Map<string, number>();
  constructor(private readonly boot: string) {}
  poll(): void {
    for (const name of readdirSync(this.boot).filter((file) => file.endsWith(".jsonl"))) {
      const kind = name === "server.jsonl" ? "server" : name === "main.jsonl" ? "main" : "window";
      this.counts[kind] += this.appended(name);
    }
  }

  /** The newlines in the bytes `name` has gained since the last read. */
  private appended(name: string): number {
    const from = this.offsets.get(name) ?? 0;
    let fd: number | null = null;
    let lines = 0;
    try {
      fd = openSync(join(this.boot, name), "r");
      const size = fstatSync(fd).size;
      const buf = Buffer.alloc(Math.min(Math.max(size - from, 0), 8 * 1024 * 1024));
      let at = from;
      while (at < size) {
        const read = readSync(fd, buf, 0, Math.min(buf.length, size - at), at);
        if (read <= 0) break;
        lines += buf.subarray(0, read).reduce((total, byte) => total + (byte === 0x0a ? 1 : 0), 0);
        at += read;
      }
      this.offsets.set(name, at);
    } catch { /* the file is not there yet */ } finally {
      if (fd !== null) closeSync(fd);
    }
    return lines;
  }
}

const sizeOf = (file: string): number => { try { return statSync(file).size; } catch { return 0; } };

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

interface Win { no: number; page: Page; bw: JSHandle; sessions: string[] }

async function adopt(app: ElectronApplication, page: Page, no: number): Promise<Win> {
  await net.watchClient(page, no); // before the page's own scripts run where they can (sprint 707)
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  await bw.evaluate((handle) => (handle as unknown as { setContentSize(width: number, height: number): void }).setContentSize(1512, 945));
  return { no, page, bw, sessions: [] };
}

async function openWindows(app: ElectronApplication, count: number): Promise<Win[]> {
  const wins = [await adopt(app, await app.firstWindow({ timeout: 30_000 }), 1)];
  for (let no = 2; no <= count; no++) {
    const [page] = await Promise.all([
      app.waitForEvent("window", { timeout: 20_000 }),
      app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-new-window")?.click(); }),
    ]);
    wins.push(await adopt(app, page, no));
  }
  return wins;
}

/** A bash that prints STREAM_PER_S lines a second: one line every 1/STREAM_PER_S s up to 20 a second (card 658's load is
 *  5 a second, a line every 0.2 s), above that bursts of lines every 0.05 s or so. */
const streamCommand = (): string => {
  const burst = Math.max(1, Math.round(STREAM_PER_S * 0.05));
  const tick = (burst / STREAM_PER_S).toFixed(4);
  return `i=0; while [ $i -lt 1000000 ]; do i=$((i+1)); j=0; while [ $j -lt ${burst} ]; do j=$((j+1)); echo "main-free tick $i.$j abcdefghijklmnopqrstuvwxyz"; done; sleep ${tick}; done`;
};

async function streamingSession(api: Session, name: string, workspace: string): Promise<string> {
  const made = await api.post("/api/session", { driver: "deterministic", name, workspace, make_repository: false, driver_params: { script: [["bash", [streamCommand()]]] } });
  return made.session_id as string;
}

interface Stage { label: string; workers: number; seconds: number | null }
interface StageResult { label: string; workers: number; seconds: number; answered: number; refused: number; serverFrom: number; serverTo: number; serverRecs: number; windowRecs: number; mainRecs: number }

const git = (...args: string[]) => (spawnSync("git", args, { encoding: "utf8" }).stdout || "").trim();

/** Everything one run holds, so its steps are small functions. */
interface Rig {
  app: ElectronApplication; launch: Launch; steps: Steps; wins: Win[]; origin: string; floodSession: string;
  serverFile: string; counter: TraceCount; probe: LoopProbe; hist: HistProbe; frame: FrameProbe; flood: Flood;
}

const setPhase = (rig: Rig, label: string) => { rig.probe.phase = label; rig.hist.phase = label; rig.frame.phase = label; };

/** Opens the windows, starts the probes, lets main idle, then loads the page as card 658 loads it. */
async function setUp(app: ElectronApplication, launch: Launch, steps: Steps): Promise<Rig> {
  const wins = await openWindows(app, WINDOWS);
  const origin = new URL(wins[0].page.url()).origin;
  const api = sessionApi(origin);
  const serverFile = join(latestBoot(launch.state), "server.jsonl");
  const t0 = performance.now();
  const rig: Rig = {
    app, launch, steps, wins, origin, floodSession: "", serverFile, counter: new TraceCount(latestBoot(launch.state)),
    probe: new LoopProbe(app, t0, () => sizeOf(serverFile)), hist: new HistProbe(app), frame: new FrameProbe(wins[0].page, wins[0].bw), flood: new Flood(),
  };
  if (!await rig.hist.start()) console.log("main_free: the in-main histogram could not be made; the round trip is the only probe");
  rig.probe.start();
  rig.frame.start();
  setPhase(rig, "idle");
  await sleep(IDLE_S * 1000);
  await Promise.all(wins.map(async (host) => {
    const roots = Array.from({ length: PANES }, (_, index) => smallWorkspace(`mf${host.no}p${index + 1}`));
    host.sessions = await Promise.all(roots.map((root, index) => streamingSession(api, `main-free-w${host.no}-p${index + 1}`, root)));
  }));
  rig.floodSession = await createSession(api, "main-free-flood", smallWorkspace("mf-flood"), false);
  setPhase(rig, "streams");
  await Promise.all(wins.map((host) => startStreams(host.page, api, steps, host.sessions, `w${host.no} `)));
  const states = await Promise.all(wins.flatMap((host) => host.sessions.map((_, index) => host.page.evaluate<string>(`window.__vm.get(${index + 1}).snapshot().connection`).catch(() => "?"))));
  console.log(`main_free: ${states.filter((state) => state === "connected").length} of ${WINDOWS * PANES} panes connected; ${steps.verdicts.filter((v) => !v.ok).length} of ${steps.verdicts.length} load steps missed (the page's own stall; not judged here)`);
  await sleep(STREAMS_S * 1000);
  return rig;
}

/** One stage of the flood: starts WORKERS clients, and returns when the stage's end condition holds. */
async function floodStage(rig: Rig, stage: Stage, floodStart: number): Promise<{ result: StageResult; target: boolean; late: boolean }> {
  setPhase(rig, stage.label);
  rig.counter.poll();
  const from = { server: rig.counter.counts.server, window: rig.counter.counts.window, main: rig.counter.counts.main, size: sizeOf(rig.serverFile) };
  const began = performance.now();
  rig.flood.start(rig.origin, rig.floodSession, stage.workers);
  let reachedAt: number | null = null;
  for (;;) {
    await sleep(1000);
    rig.counter.poll();
    if (sizeOf(rig.serverFile) >= TRACE_BYTES && reachedAt === null) { reachedAt = performance.now(); setPhase(rig, `${stage.label}-past-${TRACE_MB}MB`); }
    const ended = stage.seconds !== null ? (performance.now() - began) / 1000 >= stage.seconds : reachedAt !== null && (performance.now() - reachedAt) / 1000 >= HOLD_S;
    if (ended || (performance.now() - floodStart) / 1000 > FLOOD_MAX_S) break;
  }
  const seconds = (performance.now() - began) / 1000;
  const done = await rig.flood.stop();
  rig.counter.poll();
  const result: StageResult = {
    label: stage.label, workers: stage.workers, seconds, answered: done.answered, refused: done.refused,
    serverFrom: from.size, serverTo: sizeOf(rig.serverFile), serverRecs: rig.counter.counts.server - from.server,
    windowRecs: rig.counter.counts.window - from.window, mainRecs: rig.counter.counts.main - from.main,
  };
  return { result, target: sizeOf(rig.serverFile) >= TRACE_BYTES, late: (performance.now() - floodStart) / 1000 > FLOOD_MAX_S };
}

async function floodAll(rig: Rig): Promise<{ results: StageResult[]; target: boolean }> {
  const stages: Stage[] = RAMP
    ? RAMP_STEPS.map((workers) => ({ label: `flood-${workers}`, workers, seconds: STAGE_S }))
    : [{ label: `flood-${WORKERS}`, workers: WORKERS, seconds: null }];
  const results: StageResult[] = [];
  const floodStart = performance.now();
  let target = false;
  for (const stage of stages) {
    const got = await floodStage(rig, stage, floodStart);
    results.push(got.result);
    target = target || got.target;
    if (got.late) break;
  }
  return { results, target };
}

/** The backend's own shutdown in a quit, from main's trace: APP_QUIT_REQUESTED (written in before-quit, just before main
 *  signals the backend) to SERVER_EXITED, and the closing record's lag after it. Null when a record is missing. */
function quitSplit(serverFile: string): { backendMs: number; closeMs: number } | null {
  const walls = new Map<string, number>();
  forEachJsonlLine(join(serverFile, "..", "main.jsonl"), (line) => {
    const m = /"wall":"([^"]+)".*?"name":"(APP_QUIT_REQUESTED|SERVER_EXITED|APP_QUIT_COMPLETED)"/.exec(line);
    if (m) walls.set(m[2], Date.parse(m[1]));
  });
  const [req, exited, done] = [walls.get("APP_QUIT_REQUESTED"), walls.get("SERVER_EXITED"), walls.get("APP_QUIT_COMPLETED")];
  return req === undefined || exited === undefined || done === undefined ? null : { backendMs: exited - req, closeMs: done - exited };
}

/** The probes stop, the report prints, the bounds judge; then ⌘Q on the same launch. */
async function finish(rig: Rig, flooded: { results: StageResult[]; target: boolean }, plant: HangPlant | null): Promise<number> {
  setPhase(rig, "after");
  await sleep(3000);
  await rig.probe.stop();
  await rig.frame.stop();
  rig.hist.stop();
  report(rig.probe.samples, rig.hist.reads, rig.frame.times, flooded.results, flooded.target);
  let code = judge(rig.probe.samples, flooded.target).code;
  // Before the quit, while the windows are up: a request open at the quit has no answer by the quit's own doing (sprint 707).
  const held = await heldRequests("main_free", net, rig.wins.map((host) => host.no), plant);
  if (held.length > 0) code = code === 2 ? 2 : 1;
  await quit(rig.app, rig.launch, rig.steps, QUIT_BOUND, "main_free");
  const total = rig.steps.verdicts[rig.steps.verdicts.length - 1].ms;
  const split = quitSplit(rig.serverFile);
  const mainShare = split ? total - split.backendMs : NaN;
  console.log(`main_free: quit to the app's exit ${total} ms (card 658's four-window p90 is ${QUIT_BOUND} ms, a total that includes the daemon's own shutdown); the backend's shutdown in it ${split ? split.backendMs : "n/a"} ms, the closing record ${split ? split.closeMs : "n/a"} ms after the backend's exit; main's share ${fmt(mainShare, 0)} ms (bound ${MAIN_QUIT_BOUND})`);
  if (!(mainShare <= MAIN_QUIT_BOUND)) { console.log(`main_free: FAIL main's share of the quit, ${fmt(mainShare, 0)} ms, is over ${MAIN_QUIT_BOUND} ms`); code = code === 2 ? 2 : 1; }
  console.log(`main_free: server.jsonl ${round(sizeOf(rig.serverFile) / 2 ** 20, 1)} MB at the end`);
  return code;
}

async function run(): Promise<number> {
  const launch = launchArgs();
  const steps = new Steps();
  const plant = plantHang(launch);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 0;
  let rig: Rig | null = null;
  try {
    console.log(`main_free: ${spawnSync("sysctl", ["-n", "machdep.cpu.brand_string"], { encoding: "utf8" }).stdout.trim()}, node ${process.version}, commit ${git("rev-parse", "--short=12", "HEAD")} (${git("rev-parse", "--abbrev-ref", "HEAD")}), ${new Date().toISOString()}`);
    console.log(`main_free: ${WINDOWS} windows x ${PANES} panes, ${STREAM_PER_S} lines/s per pane, ${RAMP ? `ramp ${RAMP_STEPS.join(",")} workers x ${STAGE_S} s` : `${WORKERS} workers until server.jsonl passes ${TRACE_MB} MB, then ${HOLD_S} s`}`);
    rig = await setUp(app, launch, steps);
    code = await finish(rig, await floodAll(rig), plant);
  } catch (err) {
    console.error(err);
    code = 2;
  } finally {
    await rig?.flood.stop().catch(() => undefined);
    await Promise.all([rig?.probe.stop(), rig?.frame.stop()]).catch(() => undefined);
    await app.close().catch(() => undefined);
    plant?.stop();
    launch.cleanup({ keep: code !== 0 });
  }
  if (code === 0) console.log("main_free: ok");
  return code;
}

// ── the report and the verdict ────────────────────────────────────────────────────────────────────

function report(samples: Sample[], reads: { phase: string; p99: number; max: number; mean: number }[], frames: { ms: number; phase: string }[], stages: StageResult[], target: boolean): void {
  const phases = [...new Set(samples.map((s) => s.phase))];
  console.log("\n== main's round trip, ms, by phase (a no-op app.evaluate every 100 ms) ==");
  for (const phase of phases) {
    const mine = samples.filter((s) => s.phase === phase);
    const lateMax = Math.max(...mine.map((s) => s.late));
    const hs = reads.filter((read) => read.phase === phase);
    const fs = frames.filter((f) => f.phase === phase).map((f) => f.ms);
    console.log(`  ${phase.padEnd(22)} round trip ${showDist(dist(mine.map((s) => s.rtt)))}; this process's start lateness max ${fmt(lateMax)}; main's own loop histogram: p99 max ${fmt(Math.max(...hs.map((read) => read.p99)))}, max ${fmt(Math.max(...hs.map((read) => read.max)))} ms (${hs.length} reads); move to next frame ${fs.length ? showDist(dist(fs)) : "no reads"}`);
  }
  console.log("\n== main's round trip, ms, by server.jsonl size ==");
  const edges = [0, 1, 10, 25, 50, 1e9].map((mb) => mb * 1024 * 1024);
  for (let i = 0; i + 1 < edges.length; i++) {
    const mine = samples.filter((s) => s.size >= edges[i] && s.size < edges[i + 1] && /^flood|^after/.test(s.phase));
    if (!mine.length) continue;
    console.log(`  ${String(round(edges[i] / 2 ** 20)).padStart(3)} to ${edges[i + 1] > 1e8 ? "  up" : String(round(edges[i + 1] / 2 ** 20)).padStart(4)} MB   ${showDist(dist(mine.map((s) => s.rtt)))}`);
  }
  console.log("\n== the flood, per stage ==");
  for (const s of stages) {
    console.log(`  ${s.label.padEnd(10)} ${s.workers} workers, ${fmt(s.seconds)} s: ${fmt(s.answered / s.seconds, 0)} requests/s answered (${s.refused} refused); server.jsonl ${fmt(s.serverFrom / 2 ** 20)} -> ${fmt(s.serverTo / 2 ** 20)} MB, ${fmt(s.serverRecs / s.seconds, 0)} server records/s; window records ${fmt(s.windowRecs / s.seconds, 0)}/s; main's own ${fmt(s.mainRecs / s.seconds, 0)}/s`);
  }
  if (!target && !RAMP) console.log(`  server.jsonl did not reach ${TRACE_MB} MB`);
}

function judge(samples: Sample[], target: boolean): { code: number } {
  const loaded = samples.filter((s) => /^flood|^after/.test(s.phase));
  const d = dist(loaded.map((s) => s.rtt));
  const sizeAtEnd = Math.max(0, ...samples.map((s) => s.size));
  console.log(`\nmain_free: over the ${loaded.length} samples from the flood's start: p50 ${fmt(d.p50)} ms, p99 ${fmt(d.p99)} ms (bound ${P99_BOUND}), max ${fmt(d.max)} ms (bound ${MAX_BOUND}); server.jsonl peak ${fmt(sizeAtEnd / 2 ** 20)} MB`);
  if (RAMP) return { code: 0 };
  if (!target) { console.log(`main_free: NOT MEASURED server.jsonl did not reach ${TRACE_MB} MB in ${FLOOD_MAX_S} s`); return { code: 2 }; }
  const broken: string[] = [];
  if (!(d.p99 < P99_BOUND)) broken.push(`p99 ${fmt(d.p99)} ms is not under ${P99_BOUND}`);
  if (!(d.max <= MAX_BOUND)) broken.push(`a sample took ${fmt(d.max)} ms, over ${MAX_BOUND}`);
  if (broken.length) { console.log(`main_free: FAIL ${broken.join("; ")}`); return { code: 1 }; }
  return { code: 0 };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === "--flood") { floodChild(args[1], args[2], Number(args[3])); return; }
  process.exit(await run());
}

main().catch((err) => { console.error(err); process.exit(2); });
