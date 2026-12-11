// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The fan-out and polls gate (sprint 670; connection-architecture refactor, stage 1; inventory rows C11, C12, C13, C14, C16,
// S01, S02). A turn can start work that the window then watches by polling and by opening panes:
//   - refreshTasks (run_controller.ts) runs on each `bash*` ToolResult and each BackgroundTaskEnded and re-arms every 3 s
//     while a task runs (C11); refreshRuns runs at attach and on TopologyRunStarted/Ended and re-arms every 2 s while a run
//     runs (C12); refreshChildren runs when a `delegate` call is made and when it returns and re-arms every 500 ms while a call
//     is open (C13). None has an in-flight guard.
//   - each delegate child opens a pane that attaches by session (attachExisting, App.tsx openSessionPane: a stream, a manifest,
//     a runs read, a graph read, a language read; S02) and each run opens a pane that attaches by path (attachRun, App.tsx
//     openRunPanes, streamRecordByPath; S01). Each is one more stream in the pool of six.
// Card 657's one bash returns at the turn's end and its sessions call no delegate or build, so it loads none of these.
//
// What it drives, in one window: PANES session panes (default 2) whose turns stream (lib/window_load.ts STREAM_COMMAND), the
// first on a workspace with the editor's files; then one more pane, the fan-out session, whose script is one `delegate` with
// three children, two `build` calls, and one `bash` in the background form that runs for 30 s. Its message is sent from the
// input bar when FANOUT_TURNS=window and from this process when FANOUT_TURNS=node (every streaming turn follows the same mode,
// as in cards 657, 664 and 669). The window then opens a pane per child and per run.
//
// What it measures, each request named: the polls' rate by route (/children, /runs, /tasks: count, rate, median gap, the most
// held open at once) and, from the window's own events, how many panes the fan-out opened and when each child's and run's
// stream attached; whether each new pane's attach and boot loaders settled within 10 s; the pool's occupancy (streams open,
// streams waiting, turn POSTs held, other requests pending, and Chromium's connections to the daemon by lsof) at each step;
// then `/run stop` and the activity line's task stop, each timed to its answer; then, in the first pane, the editor opening
// a file, saving, searching and watching, with each read timed.
//
// What it asserts: every child and run pane attaches within 10 s of its start; no request of a new pane's boot waits over 10 s;
// the stop requests settle within 5 s; no editor read waits over 5 s. The poll rates are reported either way, as the baseline
// stage 7 must bring to zero requests: with FANOUT_STAGE=7 the gate also fails when any /tasks, /runs or /children request
// leaves the window. Exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.
//
// The window holds at most eight panes (web/app/derive/panes.ts MAX_PANES). The fan-out needs PANES + 1 + 3 + 2, so with
// PANES above 2 the app itself refuses the panes that do not fit ("eight panes are open; close one", a line in the caller's
// transcript). The gate counts the panes the app could open and asserts on those; the refusals are reported, not asserted.
// Run with PANES=1..4 to see where the pool of six first runs out.
//
// T4 (electron/main/invariants) breaks for each pane the editor hides while it folds (BLACKBOARD 2026-12-05, card 667); the editor
// is opened in pane 1, so a T4 for any other pane is counted and reported, and any other break fails the run.
// Drivers are lib/window_load.ts, shared with connection_budget.ts, four_windows_load.ts and write_rate.ts. Sprint 695: the polls, the stops
// and the new panes' attach reads are the controller's, which run in the pane's window host, and the editor's run in the window's; the gate
// reads them at the client boundary (`Network.watchClient`) beside the page's network, so the poll rates below count the requests there.
// SHAKEOUT_APP=<Substrate.app> runs the bundle. It joins gates:electron at milestone 1.

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { PaneDrawnConnection, Signal } from "../../web/vocabulary/signals.gen";
import { TaskStatus } from "../../web/vocabulary/statuses.gen";
import { forEachJsonlLine, windowRecords } from "../library/trace_reading";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { scratchDir } from "../library/scratch_folders";
import {
  ATTACH_BOUND, READ_BOUND, REPLY_BOUND, Network, Steps, chromiumConnections, createSession, editorWorkspace, exercise, fileServiceRecords, isTurnPost, paneState,
  pendingLine, plantHang, reportTracker, sendFromPane, sessionApi, sleep, smallWorkspace, splitPane, startAttach, startStreams, until, type HangPlant, type Session, type TurnStart, type Tracked,
} from "./lib/window_load";

const PANES = Number(process.env.PANES ?? 2);
const TURNS = (process.env.FANOUT_TURNS ?? "node") as TurnStart;
const STAGE = process.env.FANOUT_STAGE ?? "";
/** How long the task's 3 s poll chain is watched before the task is stopped. */
const OBSERVE_MS = Number(process.env.FANOUT_OBSERVE_MS ?? 9_000);
const STOP_BOUND = 5_000;
const CHILDREN = 3;
/** Builds in the script; each opens a run pane. FANOUT_BUILDS=0 or 1 leaves room in the pool of six to read the polls on a pool that is not full. */
const RUNS = Number(process.env.FANOUT_BUILDS ?? 2);
const MAX_PANES = 8;
const BACKGROUND_SECONDS = 30;
const MAX_LISTED = 20;
const TICK = 50;
const START_BOUND = 3 * REPLY_BOUND;

const net = new Network();
let plant: HangPlant | null = null;
const waitingLines = () => net.pendingNow().map((entry) => pendingLine(entry));
const steps = new Steps(undefined, waitingLines);

// ── the fan-out session ───────────────────────────────────────────────────────────────────────────

/** `delegate` with three children, two builds, one background `bash` of 30 s (Bash's positional args: cmd, timeout_s,
 *  run_in_background; DelegateArgs takes one dict). */
const FAN_SCRIPT = [
  ["delegate", [{ children: Array.from({ length: CHILDREN }, (_, index) => ({ name: `kid${index + 1}`, task: `say hello from child ${index + 1}` })) }]],
  ...[{ task: "look at a.txt" }, { task: "look again", files: ["a.txt"] }].slice(0, RUNS).map((card) => ["build", [card]]),
  ["bash", [`sleep ${BACKGROUND_SECONDS}`, 120, true]],
];

// ── what the window reports ───────────────────────────────────────────────────────────────────────

interface PaneRead {
  id: number; sessionId: string | null; viewOnly: string | null; connection: string; envelopes: number;
  runs: { run_id: string; running: boolean }[]; tasks: { task_id: string; running: boolean }[];
}
interface TapeRead { paneId: number; tag: string; at: number; payload: Record<string, unknown> }
interface Sample { panes: PaneRead[]; tape: TapeRead[] }

const TAGS = [Signal.DELEGATE_CHILD_STARTED, Signal.RUN_STARTED, Signal.STREAM_ATTACHED, Signal.PANE_OPENED, Signal.RECORD_OPENED];

const sample = (win: Page, since: number) => win.evaluate<Sample>(`(function () {
  var vm = window.__vm, keep = ${JSON.stringify(TAGS)}, out = { panes: [], tape: [] };
  vm.paneIds().forEach(function (id) {
    var s = vm.get(id).snapshot();
    out.panes.push({ id: id, sessionId: s.sessionId, viewOnly: s.viewOnly, connection: s.connection, envelopes: s.rawEnvelopes.length,
      runs: s.runs.map(function (r) { return { run_id: r.run_id, running: !!r.running }; }),
      tasks: s.backgroundTasks.map(function (t) { return { task_id: t.task_id, running: t.status === ${JSON.stringify(TaskStatus.RUNNING)} }; }) });
  });
  (window.__vmTape || []).forEach(function (e) { if (e.at >= ${since} && keep.indexOf(e.tag) >= 0) out.tape.push({ paneId: e.paneId, tag: e.tag, at: e.at, payload: e.payload }); });
  return out;
})()`);

interface Born { startAt: number; paneSeen: number | null; attached: number | null; pane: number | null }

/** What the window did, read from its panes and its event tape every 50 ms while the fan-out runs. */
class Timeline {
  readonly children = new Map<string, Born>();
  readonly runs: { runId: string; born: Born }[] = [];
  readonly paneOpened = new Map<number, string>();
  /** When each pane's window wrote STREAM_ATTACHED: a stream that ends within a sample (a build that ends at once) is seen connected by no 50 ms read, and was attached all the same. */
  private readonly attachedAt = new Map<number, number>();
  last: Sample = { panes: [], tape: [] };
  private readonly seen = new Set<string>();
  private since = 0;
  private running = false;
  private loop: Promise<void> = Promise.resolve();

  constructor(private readonly win: Page, private readonly fanPane: number, private readonly known: Set<number>) {}

  begin(): void {
    this.since = Date.now();
    this.running = true;
    this.loop = (async () => { while (this.running) { await this.tick().catch(() => undefined); await sleep(TICK); } })();
  }

  async end(): Promise<void> { this.running = false; await this.loop; }

  fan(): PaneRead | undefined { return this.last.panes.find((pane) => pane.id === this.fanPane); }

  private async tick(): Promise<void> {
    const now = Date.now();
    const read = await sample(this.win, this.since);
    this.last = read;
    for (const entry of read.tape) this.take(entry);
    for (const pane of read.panes) this.bindChild(pane, now);
    const runPanes = read.panes.filter((pane) => pane.viewOnly !== null && !this.known.has(pane.id) && ![...this.children.values()].some((child) => child.pane === pane.id));
    runPanes.forEach((pane, index) => { if (this.runs[index]) this.mark(this.runs[index].born, pane, now); });
  }

  /** One window event, once: a child announced, a run started, a pane opened. */
  private take(entry: TapeRead): void {
    const key = `${entry.paneId}|${entry.tag}|${entry.at}|${JSON.stringify(entry.payload)}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    const born: Born = { startAt: entry.at, paneSeen: null, attached: null, pane: null };
    if (entry.tag === String(Signal.DELEGATE_CHILD_STARTED)) this.children.set(String(entry.payload.session_id), born);
    else if (entry.tag === String(Signal.RUN_STARTED)) this.runs.push({ runId: String(entry.payload.run_id), born });
    else if (entry.tag === String(Signal.PANE_OPENED)) this.paneOpened.set(entry.paneId, String(entry.payload.cause));
    else if (entry.tag === String(Signal.STREAM_ATTACHED) && !this.attachedAt.has(entry.paneId)) this.attachedAt.set(entry.paneId, entry.at);
  }
  private bindChild(pane: PaneRead, now: number): void {
    const child = pane.sessionId ? this.children.get(pane.sessionId) : undefined;
    if (child && pane.id !== this.fanPane) this.mark(child, pane, now);
  }

  /** The pane showing a child or a run: seen at its first sample, attached at the first sample that reads connected. */
  private mark(born: Born, pane: PaneRead, now: number): void {
    born.pane = pane.id;
    born.paneSeen ??= now;
    if (pane.connection === String(PaneDrawnConnection.CONNECTED)) born.attached ??= now;
    const wrote = this.attachedAt.get(pane.id);
    if (wrote !== undefined && wrote >= born.startAt) born.attached ??= wrote;
  }
}

// ── the pool ──────────────────────────────────────────────────────────────────────────────────────

let port = "";
const occupancyLog: string[] = [];
let peakOccupied = 0;

/** The pool of six, as the window sees it and as the operating system does. */
function occupancy(label: string): void {
  const open = net.streamsOpen(1).length;
  const waitingStreams = net.pendingNow(1).filter((entry) => entry.type === "eventsource").length;
  const held = net.heldTurns(1).length;
  const other = net.pendingNow(1).filter((entry) => entry.type !== "eventsource" && !isTurnPost(entry)).length;
  const connections = chromiumConnections(port);
  peakOccupied = Math.max(peakOccupied, connections);
  const line = `${label}: ${open} streams open, ${waitingStreams} waiting for a connection, ${held} turn POST(s) held, ${other} other request(s) pending; Chromium holds ${connections} connection(s) to the daemon (the pool is six)`;
  occupancyLog.push(line);
  console.log(`fanout_and_polls: pool — ${line}`);
}

// ── poll rates ────────────────────────────────────────────────────────────────────────────────────

const ROUTES: [string, RegExp][] = [["/children", /\/children$/], ["/runs", /\/runs$/], ["/tasks", /\/tasks$/]];

const median = (values: number[]) => values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : 0;

/** The most requests of one list held open at once, each from its send to its answer (or to now). */
function mostAtOnce(entries: Tracked[]): number {
  const now = Date.now();
  const edges = entries.flatMap((entry) => [[entry.t0, 1], [entry.tResponse ?? entry.tEnd ?? now, -1]] as [number, number][]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let open = 0;
  let peak = 0;
  for (const [, delta] of edges) { open += delta; peak = Math.max(peak, open); }
  return peak;
}

/** The poll routes' requests from the window: count, rate over the span first to last, median gap, slowest answer, most held open at once. */
function pollRates(fan: string): number {
  let total = 0;
  console.log("fanout_and_polls: poll rates, GET requests the window sent by route (the fan-out session, then every other pane's attach-time reads):");
  for (const [name, route] of ROUTES) {
    for (const [who, mine] of [["fan-out session", (entry: Tracked) => entry.path.includes(encodeURIComponent(fan))], ["other panes", (entry: Tracked) => !entry.path.includes(encodeURIComponent(fan))]] as const) {
      const hits = net.tracked.filter((entry) => entry.win === 1 && entry.method === "GET" && route.test(entry.path.split("?")[0]) && mine(entry)).sort((a, b) => a.t0 - b.t0);
      total += who === "fan-out session" ? hits.length : 0;
      const span = hits.length > 1 ? (hits[hits.length - 1].t0 - hits[0].t0) / 1000 : 0;
      const gaps = hits.slice(1).map((entry, index) => entry.t0 - hits[index].t0);
      const slowest = hits.reduce((worst, entry) => Math.max(worst, (entry.tResponse ?? Date.now()) - entry.t0), 0);
      const unanswered = hits.filter((entry) => entry.tResponse === null).length;
      console.log(`  ${name} (${who}): ${hits.length} requests${span > 0 ? `, ${(hits.length / span).toFixed(2)} per second over ${span.toFixed(1)} s, median gap ${median(gaps)} ms` : ""}, slowest answered in ${slowest} ms, most at once ${mostAtOnce(hits)}, ${unanswered} unanswered`);
    }
  }
  return total;
}

function allPollRequests(): number {
  return net.tracked.filter((entry) => entry.win === 1 && ROUTES.some(([, route]) => route.test(entry.path.split("?")[0]))).length;
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

interface Rig { win: Page; api: Session; fan: string; fanPane: number; timeline: Timeline; editorRoot: string; editorSession: string }

async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  // Before the page's own scripts run where they can: its first requests (the boot loaders) are the controller's, in the window host.
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
  const origin = new URL(win.url()).origin;
  port = new URL(origin).port;
  net.watch(win, origin, 1);
  const api = sessionApi(origin);
  const editorRoot = editorWorkspace("fan");
  const roots = [editorRoot, ...Array.from({ length: PANES - 1 }, (_, index) => smallWorkspace(`fan${index + 2}`))];
  const streamers = await Promise.all(roots.map((root, index) => createSession(api, `fanout-${index + 1}`, root, true)));
  const folder = scratchDir("fanout-");
  writeFileSync(join(folder, "a.txt"), "a file for the builds to look at\n");
  const made = await api.post("/api/session", { driver: "deterministic", name: "fanout", workspace: folder, driver_params: { script: FAN_SCRIPT } });
  const fan = made.session_id as string;
  await startStreams(win, api, steps, streamers, "", TURNS);
  const fanPane = PANES + 1;
  await splitPane(win, fanPane);
  await startAttach(win, fanPane, fan);
  await steps.step(`pane ${fanPane} (the fan-out session) stream attached`, ATTACH_BOUND, async () => {
    await until(`pane ${fanPane} connected`, ATTACH_BOUND, () => paneState(win, fanPane), (state) => state?.sessionId === fan && state.connection === String(PaneDrawnConnection.CONNECTED));
  });
  const known = new Set(Array.from({ length: fanPane }, (_, index) => index + 1));
  return { win, api, fan, fanPane, timeline: new Timeline(win, fanPane, known), editorRoot, editorSession: streamers[0] };
}

/** The panes the app can open for the fan-out: the window holds eight. */
function capacity(): { children: number; runs: number } {
  const room = Math.max(0, MAX_PANES - (PANES + 1));
  return { children: Math.min(CHILDREN, room), runs: Math.min(RUNS, Math.max(0, room - CHILDREN)) };
}

const verdictOf = (name: string, bound: number, ms: number | null, what: string, extra: string[] = []) => {
  const ok = ms !== null && ms <= bound;
  steps.verdicts.push({ name, bound, ms: ms ?? bound, ok, why: ms === null ? `${what} never happened` : `${what} took ${ms} ms`, streams: "", ...(ok ? {} : { pending: [...waitingLines(), ...extra] }) });
};

/** The fan-out message, then every child and run pane timed from the window's own start event to its stream. */
async function fanOut(rig: Rig): Promise<void> {
  const { win, api, fan, fanPane, timeline } = rig;
  const room = capacity();
  occupancy("before the fan-out message");
  timeline.begin();
  const sentAt = Date.now();
  if (TURNS === "node") void api.post(`/api/session/${fan}/turn`, { text: "fan out" }).catch(() => undefined);
  else await steps.step("the fan-out pane sends its message", READ_BOUND, () => sendFromPane(win, fanPane, "fan out"));
  const children = steps.step(`the delegate call starts its ${CHILDREN} children`, START_BOUND, async () => {
    await until("children announced", START_BOUND, () => Promise.resolve(timeline.children.size), (count) => count >= CHILDREN);
    occupancy(`${CHILDREN} children announced, ${Date.now() - sentAt} ms after the message`);
  });
  // The stop is asked for the moment the window lists a run as running: a deterministic build is short.
  const runs = RUNS > 0 ? steps.step(`the ${RUNS} builds start their runs`, START_BOUND, async () => {
    await until("runs announced", START_BOUND, () => Promise.resolve(timeline.runs.length), (count) => count >= RUNS);
  }).then(() => undefined) : Promise.resolve();
  await Promise.all([children, RUNS > 0 ? stopRun(rig) : Promise.resolve(), runs]);
  // Each pane is given its bound from its own start; waiting for the last bound to pass settles all of them.
  const lastStart = Math.max(...[...timeline.children.values()].map((born) => born.startAt), ...timeline.runs.map((run) => run.born.startAt), Date.now());
  const settleBy = lastStart + ATTACH_BOUND + 1_000;
  const expected = () => room.children + room.runs;
  const attachedNow = () => [...timeline.children.values()].filter((born) => born.attached !== null).length + timeline.runs.filter((run) => run.born.attached !== null).length;
  while (Date.now() < settleBy && attachedNow() < expected()) await sleep(TICK);
  occupancy(`panes attached or past their bound, ${attachedNow()} of ${expected()} the app could open`);
}

/** The panes the fan-out opened, each with its start event, as [name, born]. */
function bornPanes(timeline: Timeline): [string, Born][] {
  return [...[...timeline.children].map(([sid, born]) => [`child ${sid.slice(2, 10)}`, born] as [string, Born]), ...timeline.runs.map((run) => [`run ${run.runId}`, run.born] as [string, Born])];
}

/** One pane's line and, when the app had room for it, its verdict. */
function judgeOne(name: string, born: Born, fits: boolean, t0: number): void {
  const opened = born.paneSeen === null ? "no pane opened" : `pane ${born.pane} opened ${born.paneSeen - born.startAt} ms after its start`;
  const took = born.attached === null ? null : born.attached - born.startAt;
  console.log(`  ${name}: started at +${born.startAt - t0} ms; ${opened}; stream ${took === null ? "never attached" : `attached ${took} ms after its start`}${fits ? "" : "; the window holds eight panes, so the app refuses this one"}`);
  if (fits) verdictOf(`${name} attached within 10 s of its start`, ATTACH_BOUND, took, "the pane's stream attaching");
}

/** Verdicts for the panes the fan-out opened, read after the timeline has run. */
function judgePanes(): void {
  const { timeline, t0 } = rigRef;
  const room = capacity();
  const born = bornPanes(timeline);
  console.log(`fanout_and_polls: the fan-out opened ${born.filter(([, b]) => b.pane !== null).length} pane(s) of ${CHILDREN + RUNS} wanted; the window holds ${MAX_PANES}, ${PANES + 1} were taken before it, so the app could open ${room.children} child pane(s) and ${room.runs} run pane(s)`);
  let child = 0;
  let run = 0;
  for (const [name, b] of born) {
    const index = name.startsWith("child") ? ++child : ++run;
    judgeOne(name, b, index <= (name.startsWith("child") ? room.children : room.runs), t0);
  }
  if (room.children - child > 0) verdictOf(`${room.children - child} more child pane(s) announced`, 0, null, "the child announcement");
  if (room.runs - run > 0) verdictOf(`${room.runs - run} more run pane(s) announced`, 0, null, "the run announcement");
  const first = Math.min(...born.map(([, b]) => b.startAt), Date.now());
  const stuck = net.tracked.filter((entry) => entry.win === 1 && entry.t0 >= first && entry.type !== "eventsource" && !isTurnPost(entry) && entry.tResponse === null && Date.now() - entry.t0 > ATTACH_BOUND);
  steps.verdicts.push({ name: "no request of the new panes' boot waits over 10 s", bound: ATTACH_BOUND, ms: stuck.reduce((worst, entry) => Math.max(worst, Date.now() - entry.t0), 0), ok: stuck.length === 0, why: `${stuck.length} request(s) sent since the fan-out waited over 10 s`, streams: "", ...(stuck.length ? { pending: stuck.map((entry) => `${entry.method} ${entry.path} pending ${Date.now() - entry.t0} ms`) } : {}) });
}

/** The stop request for a run, as the window sends it: `/run stop` on the input line while the pane lists the run as running; when the
 *  run has already ended (a deterministic build ends in under half a second, and nothing here can hold one open) the controller's
 *  own `stopRun`, the call `/run stop` makes, so the request still crosses the pool and is timed. */
async function stopRun(rig: Rig): Promise<void> {
  const { win, fan, fanPane, timeline } = rig;
  const listed = await until("the pane lists a run", START_BOUND, () => Promise.resolve(timeline.fan()?.runs ?? []), (rows) => rows.length > 0).catch(() => []);
  if (listed.length === 0) {
    steps.verdicts.push({ name: "/run stop settles within 5 s", bound: STOP_BOUND, ms: 0, ok: false, why: "the pane listed no run within 30 s of the message", streams: "", pending: waitingLines() });
    return;
  }
  const target = listed[listed.length - 1].run_id;
  const live = listed.some((run) => run.running);
  const since = Date.now();
  const asked = () => net.tracked.find((entry) => entry.method === "POST" && entry.t0 >= since && entry.path === `/api/session/${fan}/runs/${target}/stop`);
  // The input line's own route (`submitLine`): the fan-out pane is one of eight and its bar may not be drawn.
  if (live) await win.evaluate(`(function () { void window.__vm.get(${fanPane}).submitLine("/run stop"); return null; })()`);
  if (live) await sleep(500);
  if (!asked()) await win.evaluate(`(function () { void window.__vm.get(${fanPane}).stopRun(${JSON.stringify(target)}); return null; })()`);
  const ms = await until("the stop request answered", STOP_BOUND, () => Promise.resolve(asked() ?? null), (found) => found !== null && found.tResponse !== null)
    .then((entry) => (entry as Tracked).tResponse as number - since, () => null);
  const sent = asked();
  verdictOf("/run stop settles within 5 s", STOP_BOUND, ms, `the stop of ${target} (${live ? "listed running; typed as /run stop" : "ended before it could be typed; sent by stopRun"}), from the start to the answer (${sent ? `request sent ${sent.t0 - since} ms after` : "request never sent"})`);
  occupancy("after the run stop");
}

/** Waits for a background task to be listed as running, lets its 3 s chain run, then clicks the activity line's stop. */
async function stopTask(rig: Rig, shots: string): Promise<void> {
  const { win, fan, timeline } = rig;
  const listed = await steps.step("the activity line lists the background task", START_BOUND, async () => {
    await until("a running task", START_BOUND, () => Promise.resolve(timeline.fan()?.tasks.some((task) => task.running) ?? false), (shown) => shown);
  });
  await win.screenshot({ path: join(shots, "fan-out.png") });
  occupancy("the task listed, every fan-out pane open");
  if (!listed) return;
  await sleep(OBSERVE_MS);
  const since = Date.now();
  // The link's own click handler, dispatched in the page: with eight panes the fan-out pane's activity line can lie under a sibling pane.
  const task = await win.evaluate<string>(`(function () { var link = document.querySelector("[data-vm-task-stop]"); if (!link) return ""; var id = link.getAttribute("data-vm-task-stop"); link.click(); return id; })()`);
  const asked = () => net.tracked.find((entry) => entry.method === "POST" && entry.t0 >= since && /\/tasks\/[^/]+\/stop$/.test(entry.path) && entry.path.includes(encodeURIComponent(fan)));
  let ms: number | null = null;
  try {
    const entry = await until("the task stop answered", STOP_BOUND, () => Promise.resolve(asked() ?? null), (found) => found !== null && found.tResponse !== null) as Tracked;
    ms = (entry.tResponse as number) - since;
  } catch { ms = null; }
  verdictOf("the task stop settles within 5 s", STOP_BOUND, ms, `the stop of task ${task || "(link gone)"}, from the click to the answer`);
  const gone = await until("the task no longer running", STOP_BOUND, () => Promise.resolve(timeline.fan()?.tasks.some((row) => row.running) ?? false), (still) => !still).then(() => true, () => false);
  console.log(`fanout_and_polls: the stopped task ${gone ? "left the activity line" : "was still listed as running 5 s after the answer"}`);
  occupancy("after the task stop");
}

/** The editor in pane 1, as a person uses it while the fan-out's streams are open. */
async function editorReads(rig: Rig, app: ElectronApplication): Promise<void> {
  const { win, editorRoot, editorSession } = rig;
  const ctx = { win, net, steps, save: () => app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-save")?.click(); }) };
  occupancy("before the editor reads");
  await exercise(ctx, { root: (await paneState(win, 1))?.workspacePath ?? editorRoot, session: editorSession, pane: 1, label: "editor" });
  occupancy("after the editor reads");
}

let rigRef: Rig & { t0: number };

// ── the report ────────────────────────────────────────────────────────────────────────────────────

function printVerdicts(): void {
  console.log("fanout_and_polls: step | bound ms | took ms | verdict");
  for (const verdict of steps.verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
}

function countByRoute(lines: string[]): string {
  const by = new Map<string, number>();
  for (const line of lines) {
    const route = line.replace(/^HELD /, "").split(" (")[0].replace(/\/(session|records)\/[^/?]+/, "/$1/<id>");
    by.set(route, (by.get(route) ?? 0) + 1);
  }
  return Array.from(by).sort((a, b) => b[1] - a[1]).map(([route, n]) => `${n} x ${route}`).join(", ");
}

/** What the window and the file service wrote, after the app has closed. The service host's tags are written by main (`main.jsonl`), the daemon's own in `server.jsonl`: both are read. */
function printTrace(launch: Launch): void {
  const records = windowRecords(launch);
  const count = (tag: Signal) => records.filter((record) => record.name === String(tag)).length;
  const opened = (cause: string) => records.filter((record) => record.name === String(Signal.PANE_OPENED) && record.payload.cause === cause).length;
  const runsAttached = records.filter((record) => record.name === String(Signal.RECORD_OPENED) && record.payload.how === "run" && record.payload.outcome === "attached").length;
  console.log(`fanout_and_polls: trace — DELEGATE_CHILD_STARTED ${count(Signal.DELEGATE_CHILD_STARTED)}; RUN_STARTED ${count(Signal.RUN_STARTED)}; PANE_OPENED delegate ${opened("delegate")}, run ${opened("run")}; RECORD_OPENED run attached ${runsAttached}; STREAM_ATTACHED ${count(Signal.STREAM_ATTACHED)}`);
  const names = fileServiceRecords(launch, [Signal.FILES_LISTED, Signal.FILE_READ, Signal.FILES_SEARCHED]).map((record) => record.name);
  console.log(`fanout_and_polls: trace — the file service wrote ${names.filter((name) => name === String(Signal.FILES_LISTED)).length} FILES_LISTED, ${names.filter((name) => name === String(Signal.FILE_READ)).length} FILE_READ, ${names.filter((name) => name === String(Signal.FILES_SEARCHED)).length} FILES_SEARCHED`);
  const room = capacity();
  const checks: [string, number, number][] = [["DELEGATE_CHILD_STARTED", count(Signal.DELEGATE_CHILD_STARTED), CHILDREN], ["RUN_STARTED", count(Signal.RUN_STARTED), RUNS], ["PANE_OPENED delegate", opened("delegate"), room.children], ["PANE_OPENED run", opened("run"), room.runs], ["RECORD_OPENED run attached", runsAttached, room.runs]];
  for (const [name, seen, want] of checks) {
    steps.verdicts.push({ name: `the trace holds ${name} x ${want}`, bound: want, ms: seen, ok: seen === want, why: `${name} was written ${seen} time(s), ${want} expected`, streams: "" });
  }
}

interface Broken { rule: string; pane: number | null }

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

/** T4 for a pane the editor hides while it folds is the scenario's own (cards 667 and 669 count it the same way). */
function judgeBreaks(state: string, code: number): number {
  const broken = breaksOf(state);
  const expected = broken.filter((entry) => entry.rule === "T4" && entry.pane !== 1);
  const other = broken.filter((entry) => !expected.includes(entry));
  console.log(`fanout_and_polls: INVARIANT_BROKEN in main.jsonl: ${expected.length} T4 for a pane behind the editor; ${other.length} other${other.length ? `: ${other.map((entry) => `${entry.rule} pane ${String(entry.pane)}`).join(", ")}` : ""}`);
  return other.length > 0 && code === 0 ? 2 : code;
}

/** The pool's arithmetic for this run: what the fan-out holds against the six. */
function poolSum(): string {
  const room = capacity();
  const streams = PANES + 1 + room.children + room.runs;
  const held = TURNS === "window" ? `, and the window's turns hold ${PANES + 1} POSTs, ${streams + PANES + 1} connections in all` : "";
  return `the fan-out needs ${PANES} streaming + 1 fan-out + ${room.children} child + ${room.runs} run = ${streams} streams${held}, against the pool of six (Chromium held at most ${peakOccupied})`;
}

function printFailure(pending: string[], missed: Steps["verdicts"], waiting: boolean): void {
  console.error(`fanout_and_polls: FAIL (${waiting ? "requests pending" : "nothing pending"}) — ${missed.length} step(s) missed with ${PANES} streaming pane(s), turns from the ${TURNS}; ${poolSum()}; ${pending.length} request(s) still pending`);
  console.error(`  pending at the end by route: ${countByRoute(pending)}`);
  for (const line of pending.slice(0, MAX_LISTED)) console.error(`  pending: ${line}`);
  if (pending.length > MAX_LISTED) console.error(`  ... and ${pending.length - MAX_LISTED} more pending`);
  for (const entry of missed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}${entry.pending?.length ? `; ${entry.pending.length} waiting then (${countByRoute(entry.pending)})` : ""}`);
}

/** The exit code: 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending. */
function finish(pending: string[]): number {
  const missed = steps.verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(`fanout_and_polls: ok — passes with ${PANES} streaming pane(s), turns from the ${TURNS}: every child and run pane attached within ${ATTACH_BOUND} ms, both stops settled within ${STOP_BOUND} ms, the editor's reads settled; ${poolSum()}. Raise PANES to find where the pool of six first runs out.`);
    return 0;
  }
  const waiting = pending.length > 0 || missed.some((entry) => (entry.pending ?? []).length > 0);
  printFailure(pending, missed, waiting);
  return waiting ? 1 : 2;
}

/** A phase that throws is a missed step, so the phases after it still run. */
async function guarded(name: string, fn: () => Promise<void>): Promise<void> {
  try { await fn(); } catch (err) {
    steps.verdicts.push({ name: `${name} ran to its end`, bound: 0, ms: 0, ok: false, why: (err as Error).message.split("\n")[0], streams: "", pending: waitingLines() });
  }
}

async function run(app: ElectronApplication, shots: string): Promise<{ code: number; pending: string[] }> {
  const rig = await setUp(app);
  rigRef = { ...rig, t0: Date.now() };
  await fanOut(rig);
  await guarded("the task stop", () => stopTask(rig, shots));
  judgePanes();
  await guarded("the editor's reads", () => editorReads(rig, app));
  await rig.timeline.end();
  const polls = pollRates(rig.fan);
  console.log(`fanout_and_polls: ${polls} poll request(s) for the fan-out session, ${allPollRequests()} for every pane; the pool's occupancy at each step:`);
  for (const line of occupancyLog) console.log(`  ${line}`);
  if (STAGE === "7") {
    const leaving = allPollRequests();
    steps.verdicts.push({ name: "no /tasks, /runs or /children request leaves the window (stage 7)", bound: 0, ms: leaving, ok: leaving === 0, why: `${leaving} poll request(s) left the window`, streams: "" });
  }
  // Before the pending list is read: it waits for a request in flight to answer, and a held one then fails the gate (sprint 707).
  await reportTracker("fanout_and_polls", net, steps, [1], plant);
  const pending = net.pendingNow().filter((entry) => !isTurnPost(entry) && entry.type !== "eventsource").map((entry) => pendingLine(entry));
  return { code: 0, pending };
}

async function main(): Promise<void> {
  if (TURNS !== "node" && TURNS !== "window") throw new Error(`FANOUT_TURNS=${String(process.env.FANOUT_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1) throw new Error(`PANES=${String(process.env.PANES)}: one streaming pane at least, the editor's`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-670-${stamp}-${PANES}-panes-${TURNS}`);
  mkdirSync(shots, { recursive: true });
  // plantsBreaks: cleanup must not exit on the T4 breaks of the panes behind the editor; judgeBreaks reads every break.
  const launch = launchArgs({ plantsBreaks: true });
  plant = plantHang(launch);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  let pending: string[] = [];
  try {
    ({ pending } = await run(app, shots));
  } catch (err) {
    console.error(`fanout_and_polls: FAIL (no verdict) — ${(err as Error).message}`);
    await rigRef?.win.screenshot({ path: join(shots, "failure.png") }).catch(() => undefined);
  } finally {
    await rigRef?.timeline.end().catch(() => undefined);
    await app.close().catch(() => undefined);
    plant?.stop();
  }
  try {
    printTrace(launch);
    printVerdicts();
    code = finish(pending);
  } catch (err) {
    console.error(`fanout_and_polls: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
  }
  code = judgeBreaks(launch.state, code);
  launch.cleanup({ keep: code !== 0 });
  process.exit(code);
}

void main();
