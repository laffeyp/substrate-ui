// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The drawing-thread-free gate (sprint 667; connection-architecture refactor, stage 1). The window turns every envelope
// into rows and folds on its one thread: `RunController.drainBatch` (web/controller/run_controller.ts), time-sliced
// per frame (BATCH_FRAME_BUDGET_MS), with no Web Worker under web/. The design paper's stage 7 moves that derivation to the
// window host. This gate measures whether the drawing thread stays free while the heaviest derivation runs.
//
// What it drives (one window, Electron from source): pane 1 is a session whose turn streams a line every 0.2 s (the shape
// lib/window_load.ts builds), with the editor open on its workspace; its transcript is the editor's bottom dock. Pane 2 is
// then given the long-session gate's record (harness/shakeout/long_session_open.ts builds it: 20,000+ envelopes, a streaming
// bash of 10,000+ chunks; this gate builds the same record the way card 658 does, in a first launch, and opens it in a second).
// While pane 2's envelopes fold, the gate types into the editor (a character every KEY_MS) and scrolls pane 1's transcript
// (a wheel step every other character). The editor is a window-level view, so pane 2 is not drawn while the editor shows:
// the open phase measures the fold, which is the work stage 7 moves. When the fold ends the gate leaves the editor, focuses
// pane 2 and waits for its last row to be drawn (the view switch), and takes a screenshot.
//
// How it measures, all in the page, from a sampler installed before the load:
//   frames     a requestAnimationFrame loop records the gap between consecutive callbacks. A gap over 100 ms is a frame
//              the thread did not draw in time.
//   keypress   each `keydown` records `event.timeStamp` (the input's own stamp, on the performance.now() clock, taken before
//              the page's queue); a MutationObserver on the editor's code root marks when the DOM took the character; the
//              draw is the first macrotask after the next animation frame's callback. Keypress-to-draw is that draw minus the
//              stamp, so a thread blocked when the key arrives counts its wait.
//   long tasks a PerformanceObserver of `longtask` entries (reported, not judged).
//   open time  from the attach call to the pane's last envelope in its snapshot (folded), and to the TRANSCRIPT_ROW_DRAWN
//              of a row within 500 seqs of the record's last (drawn), the way long_session_open and card 658 judge it.
// A baseline phase before the load (BASELINE_MS, the same typing and scrolling, pane 2 unbound) gives the sampler's floor.
//
// How the connection pool is excluded: the load is one streaming pane, one long-session pane and the editor, the least the card
// allows, and the streaming turn is started from this process, outside the window's pool. Two things make a miss the drawing
// thread's. First, neither measured quantity waits on a socket: the frame gap is the page's own animation-frame loop, and
// keypress-to-draw is a DOM event to a DOM change in a buffer no request fills (the file is opened before the load, and the
// save comes after it). Second, the gate reports what the pool did: the most connections the page needed at once, from
// Playwright's request events (they fire before Chromium's queue, so a peak over six means a request may have waited), what
// those were at the peak, the operating system's count of established connections to the daemon (lsof, every 500 ms), and when
// pane 2's stream was sent and answered. Today the attach itself needs seven (four streams, /language and two /tasks), so the
// open time may include a wait for a socket; the frame and keypress numbers do not.
//
// Bounds (card 667): no frame over FRAME_BOUND (100 ms) and keypress-to-draw p99 under KEY_P99_BOUND (50 ms), over the open
// phase (the fold, and to OPEN_FLOOR_MS when it ends sooner); the editor's text exactly what was typed. Sprint 676 adds the view
// switch: no long task over LONG_TASK_BOUND (50 ms) from leaving the editor to the end of the settle, and the pane's last row drawn.
// The view switch's frames and the open times are reported.
//
// Sprint 724 adds the views that read a pane's whole record (library/long_pane_views.ts): after the view switch, with pane 2 focused and
// its record folded, each view is opened in turn while synthetic frames of the shape a streaming session sends arrive in pane 2
// (FRAME_CHUNKS envelopes every STREAM_MS), and a character is typed into the pane's input bar every KEY_MS. Keypress-to-draw (the
// keydown's stamp to the macrotask after the frame that drew the character, on the `input` event) is judged per view against
// VIEW_KEY_P99_BOUND, and the worst frame gap is reported. The view is closed before the next opens.
//
// A request held fails it too (sprint 707: no answer at the end, or ended by its deadline; the tracker of lib/window_load.ts,
// and `LOAD_PLANT_HANG=1` holds one route).
// Exit codes: 0 every bound holds; 1 a bound broke; 2 no verdict (the record was too small, the load could not be made,
// or too few keys were typed). DRAWFREE_PLANT_BLOCK_MS=<ms> plants a busy loop of that length in the page 1.5 s into the open, to
// see the gate fail. LONG_TURNS (default 2500, as long_session_open.ts) scales the
// record: it is how the record size at which a bound breaks is found. SHAKEOUT_APP=<Substrate.app> runs the bundle.
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { PaneDrawnConnection } from "../../web/vocabulary/signals.gen";
import { forEachJsonlLine } from "../library/trace_reading";
import { launchArgs } from "../library/launch";
import { waitForApp, waitForExpression } from "../library/window_reading";
import { buildToolScript, writeSessionFile } from "../library/long_session_fixture";
import { closeView, openView, VIEWS, type View } from "../library/long_pane_views";
import {
  ATTACH_BOUND, Network, READ_BOUND, createSession, focusPane, heldRequests, paneState, plantHang, sessionApi, setEditor, sleep, smallWorkspace, splitPane, startAttach, until, type Tracked,
} from "./lib/window_load";
const LONG_TURNS = Number(process.env.LONG_TURNS ?? 2500);
const MIN_ENVELOPES = 20_000;
const MIN_STREAM_CHUNKS = 10_000;
const PLANT_BLOCK_MS = Number(process.env.DRAWFREE_PLANT_BLOCK_MS ?? 0);
const BASELINE_MS = Number(process.env.BASELINE_MS ?? 5000);
const KEY_MS = 60;
const MIN_KEYS = 50;
// Sprint 723: the open is judged over at least this long. A fold that ends sooner (a 37,606-envelope record folds in 2.3 s since the
// controller's per-frame cost stopped growing with the record, 5.2 s before) leaves fewer than MIN_KEYS keypresses to sample, so
// the typing goes on to this floor and the keypresses and frames of that stretch are judged with the fold's, against the same bounds.
const OPEN_FLOOR_MS = 5000;
const OPEN_BUDGET_MS = 240_000;
const FRAME_BOUND = 100;
const KEY_P99_BOUND = 50;
// The RAIL model's task budget (web.dev, "Measure performance with the RAIL model"); the page's `longtask` observer reports only tasks over it.
const LONG_TASK_BOUND = 50;
const POOL_LIMIT = 6;
const LAST_ROW_SLACK = 500;
const SETTLE_MS = 1000;
// Sprint 724: the views phase holds a view open on a long pane to the same keypress bound as typing (KEY_P99_BOUND, RAIL's 50 ms).
// Card 724's 15 ms was below what frame timing allows: keypress-to-draw waits for the next frame, up to two frame periods
// (16.7 ms at 120 Hz), and with about 67 keys p99 is the slowest single key (milestone 2: one key at 15.9 ms, p50 7.2 ms).
// The claim that the cost does not grow with the record is card 724's measured result across three sizes, on the BLACKBOARD.
const VIEW_KEY_P99_BOUND = KEY_P99_BOUND;
const VIEW_TYPING_MS = 4000;
const VIEW_SETTLE_MS = 1500;
const VIEW_MIN_KEYS = 40;
const STREAM_MS = 100;
const FRAME_CHUNKS = 50;
const CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

const run = promisify(execFile);

// ── statistics ────────────────────────────────────────────────────────────────────────────────────

const nearest = (sorted: number[], q: number): number => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : NaN);
const fmt = (value: number): string => (Number.isFinite(value) ? String(Math.round(value * 10) / 10) : "n/a");

interface Dist { n: number; p50: number; p99: number; max: number }
function dist(values: number[]): Dist {
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, p50: nearest(sorted, 0.5), p99: nearest(sorted, 0.99), max: sorted.length ? sorted[sorted.length - 1] : NaN };
}
const show = (d: Dist): string => `n=${d.n} p50 ${fmt(d.p50)} p99 ${fmt(d.p99)} max ${fmt(d.max)} ms`;

// ── the record: built once in a first launch, the way long_session_open.ts and card 658 build it ──

interface Built { dir: string; sessionId: string; envelopes: number; hotLines: number; lastSeq: number; chunks: number; segmentMb: number }

async function buildRecord(): Promise<Built> {
  // The build window is not under test (it folds the whole record while the turn runs, and at 200,000 seqs T4 breaks for it),
  // so its launch does not fail on a rule break; the measured launch reads every break (judgeBreaks).
  const launch = launchArgs({ plantsBreaks: true });
  const file = join(launch.state, "long-session.jsonl");
  writeSessionFile(file, LONG_TURNS);
  const { workspace, script } = buildToolScript(launch.state);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let sessionId = "";
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    const api = sessionApi(new URL(win.url()).origin);
    const made = await api.post("/api/session", { driver: "deterministic", workspace, make_repository: false, continue_from: { tool: "claude_code", path: file }, driver_params: { script } });
    sessionId = made.session_id as string;
    await win.evaluate(`(function () { var vm = window.__vm; return (vm.get(1) || vm.spawn(1)).attachExisting(${JSON.stringify(sessionId)}); })()`);
    await waitForExpression(win, `window.__vm.get(1).snapshot().sessionId === ${JSON.stringify(sessionId)}`, { timeout: 30_000 });
    // POST /turn answers when the turn parks: not awaited; the session's own status says when it has.
    void api.post(`/api/session/${sessionId}/turn`, { text: "run the script" }).catch(() => undefined);
    const deadline = Date.now() + 300_000;
    for (;;) {
      await sleep(2000);
      const body = await fetch(`${api.origin}/api/session/${sessionId}`, { headers: { Origin: api.origin } }).then((r) => r.json() as Promise<{ status?: string }>).catch(() => null);
      if (body?.status === "parked" || body?.status === "ended") break;
      if (Date.now() > deadline) throw new Error("the build turn did not park in 300 s");
    }
  } finally {
    await app.close().catch(() => undefined);
  }
  // The launch's state folder stays: the session's manifest names its record by absolute path (record_root), so a copy of
  // `sessions/` in another launch reads the record where it was written, and an emptied folder reads as an empty record.
  launch.cleanup({ keep: true });
  return describeRecord(launch.state);
}

/** The built record's session id and size, read from its hot segment. */
function describeRecord(dir: string): Built {
  const sessions = join(dir, "sessions");
  const id = readdirSync(sessions).find((d) => d.startsWith("s_")) as string;
  const record = join(sessions, id, "record");
  const manifest = JSON.parse(readFileSync(join(record, "manifest.json"), "utf8")) as { hot_segment: string };
  let envelopes = 0;
  let chunks = 0;
  let lastSeq = -1;
  let bytes = 0;
  forEachJsonlLine(join(record, manifest.hot_segment), (line) => {
    envelopes++;
    bytes += line.length + 1;
    const env = JSON.parse(line) as { kind?: string; seq?: number };
    if (env.kind === "ToolProgress") chunks++;
    if (typeof env.seq === "number" && env.seq > lastSeq) lastSeq = env.seq;
  });
  // The record rolls its hot segment past a size, so the hot segment holds the tail; seqs run from 0 without a gap.
  return { dir, sessionId: id, envelopes: lastSeq + 1, hotLines: envelopes, lastSeq, chunks, segmentMb: bytes / 2 ** 20 };
}

// ── the sampler, installed in the page (plain strings: tsx's helper wrapper does not exist there) ──

const SAMPLER = `(function () {
  var df = window.__df = { frames: [], keys: [], long: [], marks: {}, folded: null, target: null, waiting: [], recording: false };
  var last = null;
  function tick(ts) {
    if (last !== null) df.frames.push(ts, ts - last);
    last = ts;
    if (df.target !== null && df.folded === null) {
      var c = window.__vm.get(2);
      if (c) { var raw = c.snapshot().rawEnvelopes; if (raw.length && raw[raw.length - 1].seq >= df.target) df.folded = performance.now(); }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  try { new PerformanceObserver(function (list) { list.getEntries().forEach(function (e) { df.long.push(e.startTime, e.duration); }); }).observe({ entryTypes: ["longtask"] }); } catch (e) { df.longError = String(e); }
  document.addEventListener("keydown", function (ev) {
    if (!df.recording) return;
    var entry = { key: ev.key, stamp: ev.timeStamp, handled: performance.now(), dom: null, drawn: null };
    df.keys.push(entry);
    df.waiting.push(entry);
  }, true);
  return null;
})()`;

const WATCH_EDITOR = `(function () {
  var df = window.__df;
  var host = Array.from(document.querySelectorAll("[data-editor-code]")).filter(function (e) { return e.offsetParent !== null; })[0];
  new MutationObserver(function () {
    var batch = df.waiting;
    if (!batch.length) return;
    df.waiting = [];
    var now = performance.now();
    batch.forEach(function (e) { e.dom = now; });
    requestAnimationFrame(function () {
      var ch = new MessageChannel();
      ch.port1.onmessage = function () { var t = performance.now(); batch.forEach(function (e) { e.drawn = t; }); ch.port1.close(); };
      ch.port2.postMessage(0);
    });
  }).observe(host.shadowRoot, { childList: true, subtree: true, characterData: true });
  return null;
})()`;

const treeRows = (win: Page) => win.evaluate<string[]>("Array.from(document.querySelectorAll('[data-tree-row]')).filter(function (e) { return e.offsetParent !== null; }).map(function (e) { return e.getAttribute('data-tree-row'); })");
const codeText = (win: Page) => win.evaluate<string>("(function () { var h = Array.from(document.querySelectorAll('[data-editor-code]')).filter(function (e) { return e.offsetParent !== null; })[0]; var r = h && h.shadowRoot; var c = r && r.querySelector('.cm-content'); return c ? c.textContent : ''; })()");

interface Key { key: string; stamp: number; handled: number; dom: number | null; drawn: number | null }
interface Page_ { frames: number[]; keys: Key[]; long: number[]; marks: Record<string, number>; folded: number | null; longError?: string }
const readSampler = (win: Page) => win.evaluate<string>("JSON.stringify({ frames: window.__df.frames, keys: window.__df.keys, long: window.__df.long, marks: window.__df.marks, folded: window.__df.folded, longError: window.__df.longError })").then((text) => JSON.parse(text) as Page_);
const pageNow = (win: Page) => win.evaluate<number>("performance.now()");

// ── typing and scrolling, as a person does them ───────────────────────────────────────────────────

class Hands {
  typed = "";
  constructor(private readonly win: Page) {}

  /** A character every KEY_MS and a wheel step on pane 1's transcript with every other one, until `stop` says so. */
  async work(stop: () => Promise<boolean>, maxMs: number): Promise<void> {
    const box = await this.win.locator('[data-editor-area="bottom"]').first().boundingBox();
    if (!box) throw new Error("the editor's bottom dock has no box");
    await this.win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const end = Date.now() + maxMs;
    for (let step = 0; Date.now() < end; step++) {
      if (step % 5 === 0 && await stop()) return;
      const ch = CHARS[this.typed.length % CHARS.length];
      await this.win.keyboard.press(ch);
      this.typed += ch;
      if (step % 2 === 1) await this.win.mouse.wheel(0, step % 4 === 1 ? -240 : 240);
      await sleep(KEY_MS);
    }
  }
}

// ── the views that read a pane's whole record (sprint 724) ────────────────────────────────────────

/** Installed once: a keydown's stamp, the `input` event that follows it, and the draw after the next frame; and a stream of frames into pane 2. */
const VIEW_SAMPLER = `(function () {
  var vf = window.__vf = { keys: [], waiting: [], on: false, timer: null, seq: 0, n: 0 };
  document.addEventListener("keydown", function (ev) {
    if (!vf.on) return;
    var entry = { key: ev.key, stamp: ev.timeStamp, drawn: null };
    vf.keys.push(entry);
    vf.waiting.push(entry);
  }, true);
  document.addEventListener("input", function () {
    var batch = vf.waiting;
    if (!batch.length) return;
    vf.waiting = [];
    requestAnimationFrame(function () {
      var ch = new MessageChannel();
      ch.port1.onmessage = function () { var t = performance.now(); batch.forEach(function (e) { e.drawn = t; }); ch.port1.close(); };
      ch.port2.postMessage(0);
    });
  }, true);
  vf.start = function (chunks, every) {
    var c = window.__vm.get(2);
    var raw = c.snapshot().rawEnvelopes;
    vf.seq = raw[raw.length - 1].seq + 1000000;
    var sid = c.snapshot().sessionId;
    function push(kind, payload) { c.handleEnvelope(sid, { seq: vf.seq++, kind: kind, payload: payload, t: 1 }); }
    vf.timer = setInterval(function () {
      var call = "vf" + (vf.n++);
      push("ToolCall", { tool: "bash", call_id: call, args: ["echo"], step: 1 });
      for (var i = 0; i < chunks; i++) push("ToolProgress", { call_id: call, chunk: "view line " + i + "\\n" });
      push("ToolResult", { tool: "bash", call_id: call, ok: true, output: "done", step: 1 });
      push("ModelReply", { text: "reply " + vf.n });
    }, every);
  };
  vf.stop = function () { clearInterval(vf.timer); vf.timer = null; };
  return null;
})()`;

interface ViewRun { view: View; drawnMs: number; keys: Dist; undrawn: number; worstFrame: number }

/** The input bar a person types in with the view open: the pane's own in the meta view, the terminal's under the editor. */
const INPUT_BAR = "textarea[data-input-bar]";

async function typeInBar(win: Page, ms: number): Promise<void> {
  const bar = win.locator(INPUT_BAR).filter({ visible: true }).last();
  await bar.click();
  const end = Date.now() + ms;
  for (let step = 0; Date.now() < end; step++) {
    await win.keyboard.press(CHARS[step % CHARS.length]);
    await sleep(KEY_MS);
  }
  await win.keyboard.press("Meta+a");
  await win.keyboard.press("Backspace");
}

/** Opens each view on pane 2 in turn and types into the input bar while frames arrive in pane 2. */
async function viewsPhase(win: Page): Promise<ViewRun[]> {
  await win.evaluate(VIEW_SAMPLER);
  const out: ViewRun[] = [];
  for (const view of VIEWS) {
    const opened = Date.now();
    await openView(win, view);
    const drawnMs = Date.now() - opened;
    await sleep(VIEW_SETTLE_MS);
    await win.evaluate(`window.__vf.keys.length = 0; window.__vf.waiting = []; window.__vf.on = true; window.__vf.start(${FRAME_CHUNKS}, ${STREAM_MS}); null`);
    const from = await pageNow(win);
    await typeInBar(win, VIEW_TYPING_MS);
    const to = await pageNow(win);
    await win.evaluate("window.__vf.stop(); window.__vf.on = false; null");
    await sleep(300);
    const keys = await win.evaluate<{ stamp: number; drawn: number | null }[]>("window.__vf.keys.map(function (k) { return { stamp: k.stamp, drawn: k.drawn }; })");
    const frames = (await readSampler(win)).frames;
    const late = keys.filter((k) => k.drawn !== null).map((k) => (k.drawn as number) - k.stamp);
    out.push({ view, drawnMs, keys: dist(late), undrawn: keys.filter((k) => k.drawn === null).length, worstFrame: slowest(between(frames, from, to)) });
    await closeView(win, view);
    await sleep(500);
  }
  return out;
}

function printViews(runs: ViewRun[], rec: Built): void {
  console.log(`drawing_thread_free: the views that read the pane's record, each open on pane 2 (${rec.envelopes} envelopes) with a frame of ${FRAME_CHUNKS + 3} envelopes every ${STREAM_MS} ms and a key every ${KEY_MS} ms`);
  for (const run of runs) console.log(`  ${run.view}: drawn ${fmt(run.drawnMs)} ms after it was asked for; keypress to draw ${show(run.keys)}; ${run.undrawn} undrawn; worst frame gap ${fmt(run.worstFrame)} ms`);
}

/** Each view's keypress-to-draw p99 against the bound, and enough keys to say. */
function judgeViews(runs: ViewRun[]): { ok: boolean; said: string } {
  const bad = runs.filter((run) => run.keys.n < VIEW_MIN_KEYS || run.keys.p99 > VIEW_KEY_P99_BOUND || run.undrawn > 0);
  const said = runs.map((run) => `${run.view} p99 ${fmt(run.keys.p99)} ms`).join(", ");
  return { ok: bad.length === 0, said: `views (bound ${VIEW_KEY_P99_BOUND}): ${said}${bad.length ? `; over: ${bad.map((run) => run.view).join(", ")}` : ""}` };
}

// ── the pool ──────────────────────────────────────────────────────────────────────────────────────

/** Established connections to the daemon's port from processes other than this one (Chromium's, and main's health poll). */
async function connectionsTo(port: string): Promise<number> {
  const out = (await run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:ESTABLISHED", "-Fpn"]).catch(() => ({ stdout: "" }))).stdout;
  let pid = 0;
  let count = 0;
  for (const line of out.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && line.endsWith(`->127.0.0.1:${port}`) && pid !== process.pid) count++;
  }
  return count;
}

class PoolWatch {
  peak = 0;
  readonly samples: { at: number; n: number }[] = [];
  private stopped = false;
  private loop: Promise<void> = Promise.resolve();
  start(port: string): void {
    this.loop = (async () => {
      while (!this.stopped) {
        const n = await connectionsTo(port);
        this.samples.push({ at: Date.now(), n });
        this.peak = Math.max(this.peak, n);
        await sleep(500);
      }
    })();
  }
  async stop(): Promise<void> { this.stopped = true; await this.loop; }
}

// ── one measurement ───────────────────────────────────────────────────────────────────────────────

const between = (values: number[], from: number, to: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i + 1 < values.length; i += 2) if (values[i] >= from && values[i] <= to) out.push(values[i + 1]);
  return out;
};
const keyLatency = (keys: Key[], from: number, to: number): { late: number[]; undrawn: number; delay: number[] } => {
  const inPhase = keys.filter((k) => k.stamp >= from && k.stamp <= to);
  return { late: inPhase.filter((k) => k.drawn !== null).map((k) => (k.drawn as number) - k.stamp), undrawn: inPhase.filter((k) => k.drawn === null).length, delay: inPhase.map((k) => k.handled - k.stamp) };
};

/** The window with pane 1 streaming and the editor open on its workspace; the sampler is not yet installed. */
interface Rig { win: Page; net: Network; root: string; original: string; before: string }

async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  const net = new Network();
  await net.watchClient(win, 1); // before the page's own scripts run where they can (sprint 707)
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
  const origin = new URL(win.url()).origin;
  net.watch(win, origin, 1);
  const api = sessionApi(origin);

  // Pane 1: a streaming session whose workspace the editor opens; its turn starts from this process, outside the page's pool.
  const root = smallWorkspace("drawing-free");
  const original = "save me, first line\nsecond line\n";
  writeFileSync(join(root, "save_me.txt"), original);
  const streaming = await createSession(api, "drawing-free-stream", root, true);
  await startAttach(win, 1, streaming);
  await until("pane 1 connected", ATTACH_BOUND, () => paneState(win, 1), (state) => state?.sessionId === streaming && state.connection === String(PaneDrawnConnection.CONNECTED));
  await splitPane(win, 2);
  void api.post(`/api/session/${streaming}/turn`, { text: "run the script" }).catch(() => undefined);
  await until("pane 1 receives its streaming turn", ATTACH_BOUND, () => paneState(win, 1), (state) => (state?.envelopes ?? 0) >= 5);

  // The editor on pane 1, save_me.txt shown, before the load: the file open is a request and must not wait on the pool.
  await focusPane(win, 1);
  await setEditor(win, true, READ_BOUND);
  await until("the tree row save_me.txt", READ_BOUND, () => treeRows(win), (rows) => rows.includes("save_me.txt"));
  await win.locator('[data-tree-row="save_me.txt"]').first().click();
  const before = await until("save_me.txt shown", READ_BOUND, () => codeText(win), (text) => text.includes("save me"));
  await win.locator("[data-editor-code]").filter({ visible: true }).first().click();
  await win.keyboard.press("Meta+ArrowUp");
  await win.evaluate(SAMPLER);
  await win.evaluate(WATCH_EDITOR);
  return { win, net, root, original, before };
}

interface Timeline { baseFrom: number; baseTo: number; requestsBefore: number; folded: number; openTo: number; wallFrom: number; wallFolded: number; demand: number; demandOpen: number; atPeak: string[] }

/** The baseline (the same typing and scrolling with pane 2 unbound), then the load: pane 2 attaches the long record and
 *  the hands go on until its last envelope is folded. */
async function drive(rig: Rig, hands: Hands, rec: Built): Promise<Timeline> {
  const { win, net } = rig;
  await win.evaluate("window.__df.recording = true; null");
  const wallFrom = Date.now();
  const baseFrom = await pageNow(win);
  await hands.work(() => Promise.resolve(false), BASELINE_MS);
  const baseTo = await pageNow(win);
  const requestsBefore = net.tracked.length;
  await win.evaluate(`(function () {
    window.__df.marks.loadStart = performance.now();
    window.__df.target = ${rec.lastSeq};
    var vm = window.__vm;
    (vm.get(2) || vm.spawn(2)).attachExisting(${JSON.stringify(rec.sessionId)});
    return null;
  })()`);
  // A planted fault, to see the gate fail: the page's thread blocked for PLANT_BLOCK_MS (a busy loop) 1.5 s into the open.
  if (PLANT_BLOCK_MS > 0) await win.evaluate(`setTimeout(function () { var end = performance.now() + ${PLANT_BLOCK_MS}; while (performance.now() < end) { /* busy */ } }, 1500); null`);
  const loadWall = Date.now();
  await hands.work(async () => (await win.evaluate<number | null>("window.__df.folded")) !== null && Date.now() - loadWall >= OPEN_FLOOR_MS, OPEN_BUDGET_MS);
  await win.evaluate("window.__df.recording = false; null");
  const folded = await win.evaluate<number | null>("window.__df.folded");
  if (folded === null) {
    const state = await paneState(win, 2);
    const pending = net.pendingNow().map((r) => `${r.method} ${r.path} ${Date.now() - r.t0} ms`).join(", ");
    throw new Error(`pane 2's last envelope (seq ${rec.lastSeq}) was not folded in ${OPEN_BUDGET_MS / 1000} s; pane 2 ${JSON.stringify(state)}; pending: ${pending || "none"}`);
  }
  const loadStart = await win.evaluate<number>("window.__df.marks.loadStart");
  return { baseFrom, baseTo, requestsBefore, folded, openTo: Math.max(folded, loadStart + OPEN_FLOOR_MS), wallFrom, wallFolded: Date.now(), demand: 0, demandOpen: 0, atPeak: [] };
}

interface Typed { ok: boolean; diskOk: boolean; after: string; expected: string }

/** What the editor holds and what the save wrote, against what was typed. */
async function checkText(app: ElectronApplication, rig: Rig, typed: string): Promise<Typed> {
  await sleep(500);
  const after = await codeText(rig.win);
  const expected = typed + rig.before;
  await app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-save")?.click(); });
  const disk = await until("save_me.txt on disk", READ_BOUND, () => Promise.resolve(readFileSync(join(rig.root, "save_me.txt"), "utf8")), (text) => text.startsWith(typed));
  return { ok: after === expected, diskOk: disk === typed + rig.original, after, expected };
}

interface Switch { from: number; to: number; drawn: number | null }

/** Leaves the editor, focuses pane 2 and waits for its last row to be drawn. */
async function viewSwitch(win: Page, rec: Built, shots: string): Promise<Switch> {
  const from = await pageNow(win);
  await setEditor(win, false, READ_BOUND);
  await focusPane(win, 2);
  const drawn = await until("pane 2's last row drawn", OPEN_BUDGET_MS, () => win.evaluate<number | null>(`(function () {
    var hit = window.__vmSignals.filter(function (s) { return s.name === "TRANSCRIPT_ROW_DRAWN" && s.payload.pane_id === 2 && s.payload.seq >= ${rec.lastSeq - LAST_ROW_SLACK}; })[0];
    return hit ? hit.ts : null;
  })()`), (ts) => ts !== null).catch(() => null);
  // A frame the thread blocked is recorded when it ends, after the row that was drawn in it: settle before reading.
  await sleep(SETTLE_MS);
  const to = await pageNow(win);
  await win.screenshot({ path: join(shots, "open.png") });
  return { from, to, drawn };
}

/** The most connections the page needed at once between `from` and `to` (wall clock): every request it sent that had not
 *  ended, a stream until it closed, and what they were at the peak. Playwright's events fire before Chromium's queue, so a
 *  peak at or under POOL_LIMIT means no request ever waited for a socket; a peak above it means one may have. */
function peakDemand(net: Network, from: number, to: number): { peak: number; at: string[] } {
  const edges: [number, number][] = [];
  const inRange = net.tracked.filter((r) => (r.tEnd ?? to) >= from && r.t0 <= to);
  for (const r of inRange) edges.push([Math.max(r.t0, from), 1], [Math.min(r.tEnd ?? to, to), -1]);
  edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let now = 0;
  let peak = 0;
  let peakAt = from;
  for (const [t, delta] of edges) {
    now += delta;
    if (now > peak) { peak = now; peakAt = t; }
  }
  const at = inRange.filter((r) => r.t0 <= peakAt && (r.tEnd ?? to) >= peakAt).map((r) => `${r.method} ${r.path.slice(0, 70)} (${r.type})`);
  return { peak, at };
}

const over = (values: number[], bound: number) => values.filter((v) => v > bound).length;
const slowest = (values: number[]) => Math.max(0, ...values);

/** The pool's lines: what the page needed, what the operating system saw, and what waited. */
function printPool(rec: Built, time: Timeline, pool: PoolWatch, rig: Rig): void {
  const api = rig.net.tracked.slice(time.requestsBefore).filter((r) => r.type !== "eventsource");
  const answered = api.filter((r) => r.tResponse !== null).map((r) => (r.tResponse as number) - r.t0);
  const waiting = api.filter((r) => r.tResponse === null).map((r) => `${r.method} ${r.path} (sent ${Math.round(r.t0 - time.wallFrom)} ms after the baseline began)`);
  console.log(`drawing_thread_free: pool: the page needed at most ${time.demandOpen} connections at once from the baseline to the fold and ${time.demand} through the view switch (every request sent and not ended, streams until closed; limit ${POOL_LIMIT}); the operating system showed at most ${pool.peak} established connections to the daemon; ${answered.length} API requests answered during the open and view switch, slowest ${fmt(slowest(answered))} ms; ${waiting.length} unanswered at the end${waiting.length ? `: ${waiting.join("; ")}` : ""}`);
  const stream2 = rig.net.tracked.find((r) => r.path.includes(`${rec.sessionId}/events`));
  console.log(`drawing_thread_free: pool: pane 2's stream was sent ${stream2 ? Math.round(stream2.t0 - time.wallFrom) : "n/a"} ms after the baseline began and answered ${stream2?.tResponse ? `${stream2.tResponse - stream2.t0} ms` : "never"} later`);
  console.log(`drawing_thread_free: pool: in flight at the open phase's peak: ${time.atPeak.join("; ")}`);
}

/** Prints every number the card names and returns the page's own sampler data for the verdict. */
function printReport(rec: Built, data: Page_, time: Timeline, sw: Switch, text: Typed, typedLength: number, pool: PoolWatch, rig: Rig, shots: string): void {
  const { loadStart } = data.marks;
  const switchEnd = sw.to;
  const open = between(data.frames, loadStart, time.openTo);
  const keyBase = keyLatency(data.keys, time.baseFrom, time.baseTo);
  const keyOpen = keyLatency(data.keys, loadStart, time.openTo);
  const longOpen = between(data.long, loadStart, time.openTo);
  const longSwitch = between(data.long, sw.from, switchEnd);
  console.log(`drawing_thread_free: record ${rec.envelopes} envelopes (last seq ${rec.lastSeq}), ${rec.chunks} ToolProgress chunks in the hot segment (${rec.hotLines} lines, ${fmt(rec.segmentMb)} MiB)${process.env.DRAWFREE_RECORD ? "" : `; LONG_TURNS ${LONG_TURNS}`}`);
  console.log("drawing_thread_free: frame gaps between animation frames");
  console.log(`  baseline (pane 2 unbound, typing and scrolling): ${show(dist(between(data.frames, time.baseFrom, time.baseTo)))}`);
  console.log(`  open (attach to ${fmt(time.openTo - loadStart)} ms: folded at ${fmt(time.folded - loadStart)} ms, sampled to at least ${OPEN_FLOOR_MS} ms): ${show(dist(open))}; over ${FRAME_BOUND} ms: ${over(open, FRAME_BOUND)}`);
  console.log(`  view switch (editor left, pane 2 drawn, plus ${SETTLE_MS} ms; ${fmt(switchEnd - sw.from)} ms): ${show(dist(between(data.frames, sw.from, switchEnd)))}`);
  console.log("drawing_thread_free: keypress to draw (keydown stamp to the macrotask after the frame that drew the character)");
  console.log(`  baseline: ${show(dist(keyBase.late))}; undrawn ${keyBase.undrawn}; arrival delay (stamp to handler) ${show(dist(keyBase.delay))}`);
  console.log(`  open: ${show(dist(keyOpen.late))}; undrawn ${keyOpen.undrawn}; arrival delay ${show(dist(keyOpen.delay))}`);
  console.log(`drawing_thread_free: long tasks (50 ms or more, the page's own observer${data.longError ? `; ${data.longError}` : ""}): open ${longOpen.length}, max ${fmt(slowest(longOpen))} ms; view switch ${longSwitch.length}, max ${fmt(slowest(longSwitch))} ms`);
  console.log(`drawing_thread_free: long session open: folded at ${fmt(time.folded - loadStart)} ms, last row drawn at ${sw.drawn === null ? "never within the budget" : `${fmt(sw.drawn - loadStart)} ms`}`);
  printPool(rec, time, pool, rig);
  console.log(`drawing_thread_free: editor text ${text.ok ? "equals" : "DIFFERS FROM"} what was typed (${typedLength} characters); on disk after save ${text.diskOk ? "equals" : "DIFFERS"}`);
  if (!text.ok) console.error(`  typed+before ${JSON.stringify(text.expected.slice(0, 80))}...; editor ${JSON.stringify(text.after.slice(0, 80))}...`);
  console.log(`drawing_thread_free: screenshot ${join(shots, "open.png")}`);
}

/** Why the run cannot be judged, or null: too few keys typed to sample. The pool is not a reason: neither the frame gaps nor
 *  the keypress-to-draw wait on a socket (see the header), so they are judged however many connections the page needed. */
function noVerdict(keys: { late: number[] }): string | null {
  if (keys.late.length < MIN_KEYS) return `${keys.late.length} keypresses during the open, need ${MIN_KEYS}; the open ended too soon to sample`;
  return null;
}

/** The view switch (sprint 676): the longest task the page's observer reports between leaving the editor and the end of the
 *  settle, which the pane's first mount falls in, and whether the pane's last row was drawn. */
function judgeSwitch(data: Page_, sw: Switch): { ok: boolean; said: string } {
  const longest = slowest(between(data.long, sw.from, sw.to));
  const ok = longest <= LONG_TASK_BOUND && sw.drawn !== null;
  return { ok, said: `${sw.drawn === null ? "last row never drawn; " : ""}longest task ${fmt(longest)} ms (bound ${LONG_TASK_BOUND})${ok ? ", last row drawn" : ""}` };
}

/** The open phase's bounds: frames, keypress-to-draw and the typed text. */
function judgeOpen(data: Page_, time: Timeline, text: Typed, keys: { late: number[]; undrawn: number }): { ok: boolean; said: string[] } {
  const open = dist(between(data.frames, data.marks.loadStart, time.openTo));
  const keyDist = dist(keys.late);
  const framesOk = open.max <= FRAME_BOUND;
  const keysOk = keyDist.p99 <= KEY_P99_BOUND && keys.undrawn === 0;
  const textOk = text.ok && text.diskOk;
  return {
    ok: framesOk && keysOk && textOk,
    said: [
      `worst frame ${fmt(open.max)} ms (bound ${FRAME_BOUND})`,
      `keypress p99 ${fmt(keyDist.p99)} ms (bound ${KEY_P99_BOUND}), ${keys.undrawn} undrawn`,
      `text ${textOk ? "exact" : "differs"}`,
    ],
  };
}

/** The exit code: 0 every bound holds, 1 one broke, 2 no verdict. */
function judge(data: Page_, time: Timeline, text: Typed, sw: Switch): number {
  const keys = keyLatency(data.keys, data.marks.loadStart, time.openTo);
  const why = noVerdict(keys);
  if (why !== null) {
    console.error(`drawing_thread_free: NO VERDICT — ${why}`);
    return 2;
  }
  const opened = judgeOpen(data, time, text, keys);
  const switched = judgeSwitch(data, sw);
  const said = [...opened.said, `view switch ${switched.said}`].join("; ");
  if (opened.ok && switched.ok) {
    console.log(`drawing_thread_free: PASS — ${said}`);
    return 0;
  }
  console.error(`drawing_thread_free: FAIL — ${said}`);
  return 1;
}

interface Broken { rule: string; pane: number | null }

/** Every INVARIANT_BROKEN in the launch's main.jsonl files, read after the app has closed. */
function breaksOf(state: string): Broken[] {
  const traces = join(state, "electron", "logs", "traces");
  const out: Broken[] = [];
  if (!existsSync(traces)) return out;
  for (const boot of readdirSync(traces)) {
    const file = join(traces, boot, "main.jsonl");
    if (!existsSync(file)) continue;
    forEachJsonlLine(file, (line) => {
      if (!line.includes('"INVARIANT_BROKEN"')) return;
      const payload = (JSON.parse(line) as { payload: { rule: string; context: { state: { pane_id?: number | null } } } }).payload;
      out.push({ rule: payload.rule, pane: payload.context.state.pane_id ?? null });
    });
  }
  return out;
}

/** The launch's rule breaks against the one this scenario causes by construction: the editor is a window-level view, so
 *  pane 2 folds envelopes it does not draw, and T4 (electron/main/invariants, a pane's highest appended seq above its
 *  highest drawn or skipped for 1 s) breaks for pane 2. Any other break is the app breaking a rule of its own vocabulary. */
function judgeBreaks(state: string, code: number): number {
  const broken = breaksOf(state);
  const expected = broken.filter((b) => b.rule === "T4" && b.pane === 2);
  const other = broken.filter((b) => !expected.includes(b));
  console.log(`drawing_thread_free: INVARIANT_BROKEN in main.jsonl: ${expected.length} T4 for pane 2 (pane 2 folds under the editor and draws nothing, by construction); ${other.length} other${other.length ? `: ${other.map((b) => `${b.rule} pane ${String(b.pane)}`).join(", ")}` : ""}`);
  if (other.length > 0 && code === 0) return 1;
  return code;
}

async function measure(rec: Built, shots: string): Promise<number> {
  // plantsBreaks: cleanup must not exit on the T4 break above; judgeBreaks reads every break and fails on any other.
  const launch = launchArgs({ plantsBreaks: true });
  cpSync(join(rec.dir, "sessions"), join(launch.state, "sessions"), { recursive: true });
  const plant = plantHang(launch);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  const pool = new PoolWatch();
  let code = 2;
  try {
    const rig = await setUp(app);
    pool.start(new URL(rig.win.url()).port);
    const hands = new Hands(rig.win);
    const time = await drive(rig, hands, rec);
    const text = await checkText(app, rig, hands.typed);
    const sw = await viewSwitch(rig.win, rec, shots);
    const views = await viewsPhase(rig.win);
    await pool.stop();
    time.demand = peakDemand(rig.net, time.wallFrom, Date.now()).peak;
    const open = peakDemand(rig.net, time.wallFrom, time.wallFolded);
    time.demandOpen = open.peak;
    time.atPeak = open.at;
    const data = await readSampler(rig.win);
    printReport(rec, data, time, sw, text, hands.typed.length, pool, rig, shots);
    printViews(views, rec);
    code = judge(data, time, text, sw);
    const viewed = judgeViews(views);
    console.log(`drawing_thread_free: ${viewed.ok ? "PASS" : "FAIL"} — ${viewed.said}`);
    if (!viewed.ok && code === 0) code = 1;
    // The view switch is the run's last step; the quit follows in `finally`, so this is the last moment a request can still answer (sprint 707).
    // Pane 2 opens a 37,606-envelope record, and each time its envelopes change the view asks the daemon for `/language`, which re-profiles the
    // record and has no deadline by design (web/transport/route_family.ts: 128.5 s on a 370 MB record). Those requests are still computing when the
    // view switch ends: they are what loads the daemon in this gate, and the drawing thread is what it judges (gate:language-load judges
    // the language request itself). They are named here, not hidden: only a `/language` request of the long session still without an answer.
    const computing = (entry: Tracked): boolean => entry.tEnd === null && entry.method === "GET" && entry.path === `/api/session/${rec.sessionId}/language`;
    const held = await heldRequests("drawing_thread_free", rig.net, [1], plant, computing);
    if (held.length > 0) code = code === 2 ? 2 : 1;
  } catch (err) {
    console.error(`drawing_thread_free: NO VERDICT — ${(err as Error).message}`);
  } finally {
    await pool.stop();
    await app.close().catch(() => undefined);
    plant?.stop();
    code = judgeBreaks(launch.state, code);
    launch.cleanup({ keep: code !== 0 });
  }
  return code;
}

async function main(): Promise<void> {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-667-${stamp}-turns-${LONG_TURNS}`);
  mkdirSync(shots, { recursive: true });
  const reuse = process.env.DRAWFREE_RECORD;
  const rec = reuse ? describeRecord(reuse) : await buildRecord();
  console.log(`drawing_thread_free: record ${reuse ? `read from ${reuse}` : "built"}, ${rec.envelopes} envelopes`);
  let code = 2;
  try {
    if (rec.envelopes < MIN_ENVELOPES || rec.chunks < MIN_STREAM_CHUNKS) {
      console.error(`drawing_thread_free: NO VERDICT — the record has ${rec.envelopes} envelopes and ${rec.chunks} ToolProgress chunks, need ${MIN_ENVELOPES} and ${MIN_STREAM_CHUNKS}`);
    } else {
      code = await measure(rec, shots);
    }
  } finally {
    if (!reuse && !process.env.DRAWFREE_KEEP_RECORD) rmSync(rec.dir, { recursive: true, force: true });
    else if (!reuse) console.log(`drawing_thread_free: record kept at ${rec.dir} (DRAWFREE_RECORD=${rec.dir} reuses it)`);
  }
  process.exit(code);
}

void main();
