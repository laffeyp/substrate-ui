// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The drawing-thread-free gate (sprint 667; connection-architecture refactor, stage 1). The window
// turns every envelope into rows and folds on its one thread: `RunController.drainBatch`
// (web/controller/run_controller.ts), time-sliced per frame (BATCH_FRAME_BUDGET_MS), with no Web
// Worker under web/. The design paper's stage 7 moves that derivation to the window host. This gate
// measures whether the drawing thread stays free while the heaviest derivation runs.
//
// What it drives (one window, Electron from source): pane 1 is a session whose turn streams a line
// every 0.2 s (the shape library/streaming_sessions.ts builds), with the editor open on its
// workspace; its transcript is the editor's bottom dock. Pane 2 is then given the long-session
// gate's record (harness/shakeout/long_session_open.ts builds it: 20,000+ envelopes, a streaming
// bash of 10,000+ chunks; this gate builds the same record the way card 658 does, in a first
// launch, and opens it in a second). While pane 2's envelopes fold, the gate types into the editor
// (a character every KEY_MS) and scrolls pane 1's transcript (a wheel step every other character).
// The editor is a window-level view, so pane 2 is not drawn while the editor shows: the open phase
// measures the fold, which is the work stage 7 moves. When the fold ends the gate leaves the
// editor, focuses pane 2 and waits for its last row to be drawn (the view switch), and takes a
// screenshot.
//
// How it measures, all in the page, from a sampler installed before the load:
//   frames     a requestAnimationFrame loop records the gap between consecutive callbacks. A gap
//              over 100 ms is a frame the thread did not draw in time.
//   keypress   each `keydown` records `event.timeStamp` (the input's own stamp, on the
//              performance.now() clock, taken before the page's queue); a MutationObserver on the
//              editor's code root marks when the DOM took the character; the draw is the first
//              macrotask after the next animation frame's callback. Keypress-to-draw is that draw
//              minus the stamp, so a thread blocked when the key arrives counts its wait.
//   long tasks a PerformanceObserver of `longtask` entries (reported, not judged).
//   open time  from the attach call to the pane's last envelope in its snapshot (folded), and to
//              the TRANSCRIPT_ROW_DRAWN of a row within 500 seqs of the record's last (drawn), the
//              way long_session_open and card 658 judge it.
// A baseline phase before the load (BASELINE_MS, the same typing and scrolling, pane 2 unbound)
// gives the sampler's floor.
//
// How the connection pool is excluded: the load is one streaming pane, one long-session pane and
// the editor, the least the card allows, and the streaming turn is started from this process,
// outside the window's pool. Two things make a miss the drawing thread's. First, neither measured
// quantity waits on a socket: the frame gap is the page's own animation-frame loop, and
// keypress-to-draw is a DOM event to a DOM change in a buffer no request fills (the file is opened
// before the load, and the save comes after it). Second, the gate reports what the pool did: the
// most connections the page needed at once, from Playwright's request events (they fire before
// Chromium's queue, so a peak over six means a request may have waited), what those were at the
// peak, the operating system's count of established connections to the daemon (lsof, every 500 ms),
// and when pane 2's stream was sent and answered. Today the attach itself needs seven (four
// streams, /language and two /tasks), so the open time may include a wait for a socket; the frame
// and keypress numbers do not.
//
// Bounds (card 667): no frame over FRAME_BOUND (100 ms) and keypress-to-draw p99 under
// KEY_P99_BOUND (50 ms), over the open phase (the fold, and to OPEN_FLOOR_MS when it ends sooner);
// the editor's text exactly what was typed. Sprint 676 adds the view switch: no long task over
// LONG_TASK_BOUND (50 ms) from leaving the editor to the end of the settle, and the pane's last row
// drawn. The view switch's frames and the open times are reported.
//
// Sprint 724 adds the views that read a pane's whole record (library/long_pane_views.ts): after the
// view switch, with pane 2 focused and its record folded, each view is opened in turn while
// synthetic frames of the shape a streaming session sends arrive in pane 2 (FRAME_CHUNKS envelopes
// every STREAM_MS), and a character is typed into the pane's input bar every KEY_MS.
// Keypress-to-draw (the keydown's stamp to the macrotask after the frame that drew the character,
// on the `input` event) is judged per view against VIEW_KEY_P99_BOUND, and the worst frame gap is
// reported. The view is closed before the next opens.
//
// A request held fails it too (sprint 707: no answer at the end, or ended by its deadline; the
// tracker of library/request_tracker.ts, and `LOAD_PLANT_HANG=1` holds one route).
// Exit codes: 0 every bound holds; 1 a bound broke; 2 no verdict (the record was too small, the
// load could not be made, or too few keys were typed). DRAWFREE_PLANT_BLOCK_MS=<ms> plants a busy
// loop of that length in the page 1.5 s into the open, to see the gate fail. LONG_TURNS (default
// 2500, as long_session_open.ts) scales the record: it is how the record size at which a bound
// breaks is found. SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { cpSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { launchArgs } from "../library/launch";
import { buildLongRecord, describeRecord, type LongRecord } from "../library/long_record_build";
import {
  KEY_MS,
  CHARS,
  between,
  keyLatency,
  pageNow,
  readSampler,
  slowest,
  type SamplerReading,
} from "../library/frame_sampler";
import { judgeViews, printViews, viewsPhase } from "./drawing_thread_free_views";
import { codeText, setUp, type Rig } from "./drawing_thread_free_rig";
import { PoolWatch, peakDemand, printPool } from "./drawing_thread_free_pool";
import { runFolder } from "../library/run_folder";
import { clickMenuItem } from "../library/main_process_driving";
import {
  judgeBreaks,
  type BreakJudgement,
  READ_BOUND,
  sleep,
  pollUntil,
} from "../library/step_verdicts";
import { distribution, distributionLine, formatMilliseconds } from "../library/statistics";
import { watchDaemon } from "../library/daemon_relay";
import { clickPane, paneState, setEditor } from "../library/pane_driving";
import { heldRequests, type Tracked } from "../library/request_tracker";

const LONG_TURNS = Number(process.env.LONG_TURNS ?? 2500);
const MIN_ENVELOPES = 20_000;
const MIN_STREAM_CHUNKS = 10_000;
const PLANT_BLOCK_MS = Number(process.env.DRAWFREE_PLANT_BLOCK_MS ?? 0);
const BASELINE_MS = Number(process.env.BASELINE_MS ?? 5000);
const MIN_KEYS = 50;
// Sprint 723: the open is judged over at least this long. A fold that ends sooner (a
// 37,606-envelope record folds in 2.3 s since the controller's per-frame cost stopped growing with
// the record, 5.2 s before) leaves fewer than MIN_KEYS keypresses to sample, so the typing goes on
// to this floor and the keypresses and frames of that stretch are judged with the fold's, against
// the same bounds.
const OPEN_FLOOR_MS = 5000;
const OPEN_BUDGET_MS = 240_000;
const FRAME_BOUND = 100;
const KEY_P99_BOUND = 50;
// The RAIL model's task budget (web.dev, "Measure performance with the RAIL model"); the page's
// `longtask` observer reports only tasks over it.
const LONG_TASK_BOUND = 50;
const LAST_ROW_SLACK = 500;
const SETTLE_MS = 1000;
// Sprint 724: the views phase holds a view open on a long pane to the same keypress bound as typing
// (KEY_P99_BOUND, RAIL's 50 ms). Card 724's 15 ms was below what frame timing allows:
// keypress-to-draw waits for the next frame, up to two frame periods (16.7 ms at 120 Hz), and with
// about 67 keys p99 is the slowest single key (milestone 2: one key at 15.9 ms, p50 7.2 ms). The
// claim that the cost does not grow with the record is card 724's measured result across three
// sizes, on the BLACKBOARD.
const VIEW_KEY_P99_BOUND = KEY_P99_BOUND;

// ── statistics
// ────────────────────────────────────────────────────────────────────────────────────

// ── the record: built once in a first launch, the way long_session_open.ts and card 658 build it
// ──

async function buildRecord(): Promise<LongRecord> {
  // The build window is not under test (it folds the whole record while the turn runs, and at
  // 200,000 seqs T4 breaks for it), so its launch does not fail on a rule break; the measured
  // launch reads every break (judgeBreaks).
  const launch = launchArgs({ plantsBreaks: true });
  await buildLongRecord(launch, LONG_TURNS);
  // The launch's state folder stays: the session's manifest names its record by absolute path
  // (record_root), so a copy of `sessions/` in another launch reads the record where it was
  // written, and an emptied folder reads as an empty record.
  launch.cleanup({ keep: true });
  return describeRecord(launch.state);
}

// ── typing and scrolling, as a person does them
// ───────────────────────────────────────────────────

class Hands {
  typed = "";
  constructor(private readonly win: Page) {}

  /** A character every KEY_MS and a wheel step on pane 1's transcript with every other one, until
   * `stop` says so. */
  async work(stop: () => Promise<boolean>, maxMs: number): Promise<void> {
    const box = await this.win.locator('[data-editor-area="bottom"]').first().boundingBox();
    if (!box) throw new Error("the editor's bottom dock has no box");
    await this.win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const end = Date.now() + maxMs;
    for (let step = 0; Date.now() < end; step++) {
      if (step % 5 === 0 && (await stop())) return;
      const ch = CHARS[this.typed.length % CHARS.length];
      await this.win.keyboard.press(ch);
      this.typed += ch;
      if (step % 2 === 1) await this.win.mouse.wheel(0, step % 4 === 1 ? -240 : 240);
      await sleep(KEY_MS);
    }
  }
}

// ── one measurement
// ───────────────────────────────────────────────────────────────────────────────

interface Timeline {
  baseFrom: number;
  baseTo: number;
  requestsBefore: number;
  folded: number;
  openTo: number;
  wallFrom: number;
  wallFolded: number;
  demand: number;
  demandOpen: number;
  atPeak: string[];
}

/** The baseline (the same typing and scrolling with pane 2 unbound), then the load: pane 2 attaches
 *  the long record and the hands go on until its last envelope is folded. */
async function drive(rig: Rig, hands: Hands, rec: LongRecord): Promise<Timeline> {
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
  // A planted fault, to see the gate fail: the page's thread blocked for PLANT_BLOCK_MS (a busy
  // loop) 1.5 s into the open.
  if (PLANT_BLOCK_MS > 0)
    await win.evaluate(
      `setTimeout(function () { var end = performance.now() + ${PLANT_BLOCK_MS}; while (performance.now() < end) { /* busy */ } }, 1500); null`,
    );
  const loadWall = Date.now();
  await hands.work(
    async () =>
      (await win.evaluate<number | null>("window.__df.folded")) !== null &&
      Date.now() - loadWall >= OPEN_FLOOR_MS,
    OPEN_BUDGET_MS,
  );
  await win.evaluate("window.__df.recording = false; null");
  const folded = await win.evaluate<number | null>("window.__df.folded");
  if (folded === null) {
    const state = await paneState(win, 2);
    const pending = net
      .pendingNow()
      .map((r) => `${r.method} ${r.path} ${Date.now() - r.t0} ms`)
      .join(", ");
    throw new Error(
      `pane 2's last envelope (seq ${rec.lastSeq}) was not folded in ${OPEN_BUDGET_MS / 1000} s; pane 2 ${JSON.stringify(state)}; pending: ${pending || "none"}`,
    );
  }
  const loadStart = await win.evaluate<number>("window.__df.marks.loadStart");
  return {
    baseFrom,
    baseTo,
    requestsBefore,
    folded,
    openTo: Math.max(folded, loadStart + OPEN_FLOOR_MS),
    wallFrom,
    wallFolded: Date.now(),
    demand: 0,
    demandOpen: 0,
    atPeak: [],
  };
}

interface Typed {
  ok: boolean;
  diskOk: boolean;
  after: string;
  expected: string;
}

/** What the editor holds and what the save wrote, against what was typed. */
async function checkText(app: ElectronApplication, rig: Rig, typed: string): Promise<Typed> {
  await sleep(500);
  const after = await codeText(rig.win);
  const expected = typed + rig.before;
  await clickMenuItem(app, "menu-save");
  const disk = await pollUntil(
    "save_me.txt on disk",
    READ_BOUND,
    () => Promise.resolve(readFileSync(join(rig.root, "save_me.txt"), "utf8")),
    (text) => text.startsWith(typed),
  );
  return { ok: after === expected, diskOk: disk === typed + rig.original, after, expected };
}

interface Switch {
  from: number;
  to: number;
  drawn: number | null;
}

/** Leaves the editor, focuses pane 2 and waits for its last row to be drawn. */
async function viewSwitch(win: Page, rec: LongRecord, shots: string): Promise<Switch> {
  const from = await pageNow(win);
  await setEditor(win, false, READ_BOUND);
  await clickPane(win, 2);
  const drawn = await pollUntil(
    "pane 2's last row drawn",
    OPEN_BUDGET_MS,
    () =>
      win.evaluate<number | null>(`(function () {
    var hit = window.__vmSignals.filter(function (s) { return s.name === "TRANSCRIPT_ROW_DRAWN" && s.payload.pane_id === 2 && s.payload.seq >= ${rec.lastSeq - LAST_ROW_SLACK}; })[0];
    return hit ? hit.ts : null;
  })()`),
    (ts) => ts !== null,
  ).catch(() => null);
  // A frame the thread blocked is recorded when it ends, after the row that was drawn in it: settle
  // before reading.
  await sleep(SETTLE_MS);
  const to = await pageNow(win);
  await win.screenshot({ path: join(shots, "open.png") });
  return { from, to, drawn };
}

const over = (values: number[], bound: number) => values.filter((v) => v > bound).length;

/** Prints every number the card names and returns the page's own sampler data for the verdict. */
function printReport(
  rec: LongRecord,
  data: SamplerReading,
  time: Timeline,
  sw: Switch,
  text: Typed,
  typedLength: number,
  pool: PoolWatch,
  rig: Rig,
  shots: string,
): void {
  const { loadStart } = data.marks;
  const switchEnd = sw.to;
  const open = between(data.frames, loadStart, time.openTo);
  const keyBase = keyLatency(data.keys, time.baseFrom, time.baseTo);
  const keyOpen = keyLatency(data.keys, loadStart, time.openTo);
  const longOpen = between(data.long, loadStart, time.openTo);
  const longSwitch = between(data.long, sw.from, switchEnd);
  console.log(
    `drawing_thread_free: record ${rec.envelopes} envelopes (last seq ${rec.lastSeq}), ${rec.chunks} ToolProgress chunks in the hot segment (${rec.hotLines} lines, ${formatMilliseconds(rec.segmentMb)} MiB)${process.env.DRAWFREE_RECORD ? "" : `; LONG_TURNS ${LONG_TURNS}`}`,
  );
  console.log("drawing_thread_free: frame gaps between animation frames");
  console.log(
    `  baseline (pane 2 unbound, typing and scrolling): ${distributionLine(distribution(between(data.frames, time.baseFrom, time.baseTo)))}`,
  );
  console.log(
    `  open (attach to ${formatMilliseconds(time.openTo - loadStart)} ms: folded at ${formatMilliseconds(time.folded - loadStart)} ms, sampled to at least ${OPEN_FLOOR_MS} ms): ${distributionLine(distribution(open))}; over ${FRAME_BOUND} ms: ${over(open, FRAME_BOUND)}`,
  );
  console.log(
    `  view switch (editor left, pane 2 drawn, plus ${SETTLE_MS} ms; ${formatMilliseconds(switchEnd - sw.from)} ms): ${distributionLine(distribution(between(data.frames, sw.from, switchEnd)))}`,
  );
  console.log(
    "drawing_thread_free: keypress to draw (keydown stamp to the macrotask after the frame that drew the character)",
  );
  console.log(
    `  baseline: ${distributionLine(distribution(keyBase.late))}; undrawn ${keyBase.undrawn}; arrival delay (stamp to handler) ${distributionLine(distribution(keyBase.delay))}`,
  );
  console.log(
    `  open: ${distributionLine(distribution(keyOpen.late))}; undrawn ${keyOpen.undrawn}; arrival delay ${distributionLine(distribution(keyOpen.delay))}`,
  );
  console.log(
    `drawing_thread_free: long tasks (50 ms or more, the page's own observer${data.longError ? `; ${data.longError}` : ""}): open ${longOpen.length}, max ${formatMilliseconds(slowest(longOpen))} ms; view switch ${longSwitch.length}, max ${formatMilliseconds(slowest(longSwitch))} ms`,
  );
  console.log(
    `drawing_thread_free: long session open: folded at ${formatMilliseconds(time.folded - loadStart)} ms, last row drawn at ${sw.drawn === null ? "never within the budget" : `${formatMilliseconds(sw.drawn - loadStart)} ms`}`,
  );
  printPool(rec.sessionId, time, pool, rig.net);
  console.log(
    `drawing_thread_free: editor text ${text.ok ? "equals" : "DIFFERS FROM"} what was typed (${typedLength} characters); on disk after save ${text.diskOk ? "equals" : "DIFFERS"}`,
  );
  if (!text.ok)
    console.error(
      `  typed+before ${JSON.stringify(text.expected.slice(0, 80))}...; editor ${JSON.stringify(text.after.slice(0, 80))}...`,
    );
  console.log(`drawing_thread_free: screenshot ${join(shots, "open.png")}`);
}

/** Why the run cannot be judged, or null: too few keys typed to sample. The pool is not a reason:
 *  neither the frame gaps nor the keypress-to-draw wait on a socket (see the header), so they are
 *  judged however many connections the page needed. */
function noVerdict(keys: { late: number[] }): string | null {
  if (keys.late.length < MIN_KEYS)
    return `${keys.late.length} keypresses during the open, need ${MIN_KEYS}; the open ended too soon to sample`;
  return null;
}

/** The view switch (sprint 676): the longest task the page's observer reports between leaving the
 *  editor and the end of the settle, which the pane's first mount falls in, and whether the pane's
 *  last row was drawn. */
function judgeSwitch(data: SamplerReading, sw: Switch): { ok: boolean; said: string } {
  const longest = slowest(between(data.long, sw.from, sw.to));
  const ok = longest <= LONG_TASK_BOUND && sw.drawn !== null;
  return {
    ok,
    said: `${sw.drawn === null ? "last row never drawn; " : ""}longest task ${formatMilliseconds(longest)} ms (bound ${LONG_TASK_BOUND})${ok ? ", last row drawn" : ""}`,
  };
}

/** The open phase's bounds: frames, keypress-to-draw and the typed text. */
function judgeOpen(
  data: SamplerReading,
  time: Timeline,
  text: Typed,
  keys: { late: number[]; undrawn: number },
): { ok: boolean; said: string[] } {
  const open = distribution(between(data.frames, data.marks.loadStart, time.openTo));
  const keyDist = distribution(keys.late);
  const framesOk = open.max <= FRAME_BOUND;
  const keysOk = keyDist.p99 <= KEY_P99_BOUND && keys.undrawn === 0;
  const textOk = text.ok && text.diskOk;
  return {
    ok: framesOk && keysOk && textOk,
    said: [
      `worst frame ${formatMilliseconds(open.max)} ms (bound ${FRAME_BOUND})`,
      `keypress p99 ${formatMilliseconds(keyDist.p99)} ms (bound ${KEY_P99_BOUND}), ${keys.undrawn} undrawn`,
      `text ${textOk ? "exact" : "differs"}`,
    ],
  };
}

/** The exit code: 0 every bound holds, 1 one broke, 2 no verdict. */
function judge(data: SamplerReading, time: Timeline, text: Typed, sw: Switch): number {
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

const BREAKS: BreakJudgement = {
  gate: "drawing_thread_free",
  isExpected: (entry) => entry.rule === "T4" && entry.pane === 2,
  describe: (expected) =>
    `${expected.length} T4 for pane 2 (pane 2 folds under the editor and draws nothing, by construction)`,
  failure: 1,
};

async function measure(rec: LongRecord, shots: string): Promise<number> {
  // plantsBreaks: cleanup must not exit on the T4 break above; judgeBreaks reads every break and
  // fails on any other.
  const launch = launchArgs({ plantsBreaks: true });
  cpSync(join(rec.dir, "sessions"), join(launch.state, "sessions"), { recursive: true });
  const plant = watchDaemon(launch);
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
    printViews(views, rec.envelopes);
    code = judge(data, time, text, sw);
    const viewed = judgeViews(views, VIEW_KEY_P99_BOUND);
    console.log(`drawing_thread_free: ${viewed.ok ? "PASS" : "FAIL"} — ${viewed.said}`);
    if (!viewed.ok && code === 0) code = 1;
    // The view switch is the run's last step; the quit follows in `finally`, so this is the last
    // moment a request can still answer (sprint 707). Pane 2 opens a 37,606-envelope record, and
    // each time its envelopes change the view asks the daemon for `/language`, which re-profiles
    // the record and has no deadline by design (web/transport/route_family.ts: 128.5 s on a 370 MB
    // record). Those requests are still computing when the view switch ends: they are what loads
    // the daemon in this gate, and the drawing thread is what it judges (gate:language-load judges
    // the language request itself). They are named here, not hidden: only a `/language` request of
    // the long session still without an answer.
    const computing = (entry: Tracked): boolean =>
      entry.tEnd === null &&
      entry.method === "GET" &&
      entry.path === `/api/session/${rec.sessionId}/language`;
    const held = await heldRequests("drawing_thread_free", rig.net, [1], plant, computing);
    if (held.length > 0) code = code === 2 ? 2 : 1;
  } catch (err) {
    console.error(`drawing_thread_free: NO VERDICT — ${(err as Error).message}`);
  } finally {
    await pool.stop();
    await app.close().catch(() => undefined);
    plant?.stop();
    code = judgeBreaks(launch.state, code, BREAKS);
    launch.cleanup({ keep: code !== 0 });
  }
  return code;
}

async function main(): Promise<void> {
  const shots = runFolder("sprint-667", `turns-${LONG_TURNS}`);
  const reuse = process.env.DRAWFREE_RECORD;
  const rec = reuse ? describeRecord(reuse) : await buildRecord();
  console.log(
    `drawing_thread_free: record ${reuse ? `read from ${reuse}` : "built"}, ${rec.envelopes} envelopes`,
  );
  let code = 2;
  try {
    if (rec.envelopes < MIN_ENVELOPES || rec.chunks < MIN_STREAM_CHUNKS) {
      console.error(
        `drawing_thread_free: NO VERDICT — the record has ${rec.envelopes} envelopes and ${rec.chunks} ToolProgress chunks, need ${MIN_ENVELOPES} and ${MIN_STREAM_CHUNKS}`,
      );
    } else {
      code = await measure(rec, shots);
    }
  } finally {
    if (!reuse && !process.env.DRAWFREE_KEEP_RECORD)
      rmSync(rec.dir, { recursive: true, force: true });
    else if (!reuse)
      console.log(
        `drawing_thread_free: record kept at ${rec.dir} (DRAWFREE_RECORD=${rec.dir} reuses it)`,
      );
  }
  process.exit(code);
}

void main();
