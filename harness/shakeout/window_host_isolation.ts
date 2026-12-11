// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One host's death harms no other window (sprint 668; connection-architecture refactor, stage 3, milestone 1).
//
// Main forks a window host for each window and one service host for the app (electron/main.ts, sprints 677 and 678), and
// restarts a host that ends on its own: a window's host for that window only, the service host for every window that had a
// service port (sprint 682). This gate holds that claim in the running app, in the shape the app is used in: two windows,
// each with two streaming panes (a bash that prints a line every 0.2 s) and an editor on a workspace of its own, and what a
// person does in that editor (lib/window_load.ts `exercise`).
//
// What it does, in order, in one launch:
//   0. Both windows come up; each editor is exercised once, so a later miss is not a setup miss.
//   1. Kill 1, SIGTERM to window 1's host. While window 2's editor is exercised (a read, a save, a 100,000-line file, a watch
//      change, a search), then window 1's editor again once its panes are back.
//   2. Kill 2, SIGKILL to window 1's host (the restarted one), the same way.
//   3. Kill 3, SIGKILL to the service host. Every window must be given a service port from the new host, and (sprint 712) a new host link
//      between its window host and the new service host, which the editors prove by the tree showing a file written after the kill.
//
// What it asserts, each against its bound:
//   - Window 2, around each window-host kill: neither pane has a gap between envelopes, in the 4 s after the kill, larger than
//     either pane's largest gap before it (all samples since the panes attached) plus 250 ms (the page's own count, sampled every 20 ms; both numbers are printed),
//     window 2's editor steps all settle in their 5 s bounds, and its trace holds no STREAM_RECONNECTING from the launch to the end of the last kill (the quit is
//     the daemon's exit and draws one in every pane; it is printed, not judged).
//   - Window 1: each pane draws STREAM_RECONNECTING, then is connected again within 5 s of the kill, and each pane's
//     STREAM_BATCH_FOLDED records over the whole run run on from seq 0 with no gap and no duplicate, so the stream resumed by
//     `since_seq` and replayed nothing. Its editor answers again.
//   - main.jsonl, per kill: WINDOW_HOST_STOPPED (reason crashed, the killed pid) then WINDOW_HOST_STARTED (reason restarted,
//     another pid) for window 1 and for no other window, no SERVICE_HOST_* tag, and PORT_CLOSED then PORT_OPENED
//     (host_restarted) for window 1's two panes and for window 1's own window-level link (sprint 689) only. Kill 3 mirrors it for SERVICE_HOST_* and each window's service port, with
//     no WINDOW_HOST_* tag, and each window's page receives a service port whose host answers with the new pid.
//   - No INVARIANT_BROKEN in main.jsonl (library/launch.ts `launchArgs` fails the gate at cleanup on one).
//
// Plant (HOST_PLANT=restart-all; the gate must fail and exits 1 when it does, 3 when it does not): a scratch copy of the
// compiled main (dist-main/) in which a window host that ends on its own also kills every other window host and the
// service host, once. The working tree is not edited; the copy is made at run time, as health_nav_characterization.ts
// makes its own. Only kill 1 runs. Window 2's panes then reconnect, which breaks its cadence bound and its trace checks.
//
// HOST_TURNS=node|window: who starts the streaming turns (lib/window_load.ts TurnStart); default node. With `window` each running
// turn's POST stays open beside its stream, and today's renderer pool of six connections starves both editors before any kill
// (the pool stage 4 removes, as in card 664 round 2); the gate then fails on the editor steps, not on isolation.
//
// Emits (reads): WINDOW_HOST_STARTED, WINDOW_HOST_STOPPED, SERVICE_HOST_STARTED, SERVICE_HOST_STOPPED, PORT_OPENED,
// PORT_CLOSED, STREAM_ATTACHED, STREAM_RECONNECTING, STREAM_BATCH_FOLDED, INVARIANT_BROKEN. No tag is added.
// Run from substrate-ui/: npm run gate:host-isolation. Exit 0 held; 1 not held; 2 the run itself failed. SHAKEOUT_APP does not
// support the plant.
import { cpSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type JSHandle, type Page } from "playwright";
import {
  PaneDrawnConnection, PortClosedHost, PortClosedReason, PortOpenedHost, PortOpenedReason, ServiceHostStartedReason, ServiceHostStoppedReason,
  Signal, WindowHostStartedReason, WindowHostStoppedReason, type SignalPayloads,
} from "../../electron/signals.gen";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { scratchDir } from "../library/scratch_folders";
import {
  Network, Steps, createSession, editorWorkspace, exercise, paneState, reportTracker, sessionApi, sleep, smallWorkspace, startStreams, until,
  type Ctx, type Session, type TurnStart, type Workspace,
} from "./lib/window_load";

const REPO_ROOT = join(__dirname, "..", "..");
const PLANT = process.env.HOST_PLANT ?? "";
const PLANTS = ["", "restart-all"];
const TURNS = (process.env.HOST_TURNS ?? "node") as TurnStart;
/** How far above its own pre-kill maximum a gap of window 2's pane may reach after a kill. Window 2's cadence is measured, not
 *  assumed: a healthy pane already shows gaps near 420 to 440 ms (the streaming turn yields envelopes in 0.4 s steps) and more
 *  under load, so a fixed bound a few tens of ms above that fails on load alone. */
const GAP_MARGIN = 250;
/** The streaming turn's own longest step between batches (lines every 0.2 s, folded in steps of up to 0.4 s):
 *  the floor of the reference gap, so a run whose pre-kill samples held only 0.2 s steps is not judged against
 *  a bound its own healthy cadence can pass. */
const STREAM_STEP_MS = 400;
/** From a kill to the pane connected again, and to a service port answering from the new host. */
const RECOVER_BOUND = 5_000;
/** The stretch after a kill in which window 2's gaps are judged. */
const AROUND_AFTER = 4_000;
/** A kill is made this long after window 2's editor load starts, so the load is under way when the host dies. */
const LOAD_HEAD_START = 700;
/** Main's wall clock for a record against this process's for the kill: records written just before it are not the kill's. */
const CLOCK_SLACK = 50;
const PANES = [1, 2];

// ── what the page and the trace hold ──────────────────────────────────────────────────────────────

/** One reading of a pane: when, how many envelopes the controller holds, and its connection state. */
interface Sample { t: number; pane: number; n: number; conn: string }
interface Pong { at: number; pid: number }

interface Win {
  no: number;
  /** The BrowserWindow id: the number in the window's trace file and in main's records. */
  id: number;
  page: Page;
  bw: JSHandle;
  sessions: string[];
  ctx: Ctx;
  root: string;
  samples: Sample[];
}

interface Rec<K extends Signal = Signal> { proc_seq: number; wall: string; window_id: number | null; pane_id?: number | null; name: K; payload: SignalPayloads[K] }

const traceDir = (launch: Launch): string => {
  const traces = join(launch.state, "electron", "logs", "traces");
  return join(traces, readdirSync(traces).sort().pop() as string);
};
const readRecs = (launch: Launch, file: string): Rec[] => {
  try { return readFileSync(join(traceDir(launch), file), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as Rec); } catch { return []; }
};
const at = (rec: Rec): number => Date.parse(rec.wall);
/** The records named `tag` written in [from, to), in the order written. */
function named<K extends Signal>(recs: Rec[], tag: K, from = -Infinity, to = Infinity): Rec<K>[] {
  return recs.filter((rec): rec is Rec<K> => rec.name === tag && at(rec) >= from && at(rec) < to);
}

// ── the kills ─────────────────────────────────────────────────────────────────────────────────────

type KillKind = "window-term" | "window-kill" | "service-kill";
interface Kill { kind: KillKind; signal: "SIGTERM" | "SIGKILL"; at: number; pid: number; until: number }
const SIGNALS: Record<KillKind, Kill["signal"]> = { "window-term": "SIGTERM", "window-kill": "SIGKILL", "service-kill": "SIGKILL" };
const isWindowKind = (kind: KillKind): boolean => kind !== "service-kill";
const isWindowKill = (kill: Kill): boolean => isWindowKind(kill.kind);
const describe = (kill: Kill): string => `${kill.signal} to the ${isWindowKill(kill) ? "window 1" : "service"} host, pid ${kill.pid}`;

/** The pid of the latest host of that kind main started, from its trace as written so far. */
function hostPid(launch: Launch, kind: KillKind, windowId: number): number {
  const main = readRecs(launch, "main.jsonl");
  const pids = kind === "service-kill"
    ? named(main, Signal.SERVICE_HOST_STARTED).map((rec) => rec.payload.pid)
    : named(main, Signal.WINDOW_HOST_STARTED).filter((rec) => rec.payload.window_id === windowId).map((rec) => rec.payload.pid);
  const pid = pids[pids.length - 1];
  if (pid === undefined) throw new Error(`no ${kind} host pid in main.jsonl`);
  return pid;
}

// ── the planted copy of main.js ───────────────────────────────────────────────────────────────────

/** The line in the compiled main where a window host that ended on its own is replaced, and the `resolve()` after it. */
const RESTART_SITE = /restartWindowHost\(win, panes, hadWindowLink\);(\s*)resolve\(\);/g;
/** What the plant adds after that restart: kill every other window host and the service host, once. Each ends on its own (main did
 *  not stop it), so main restarts each as it does a host that crashed. */
const KILL_ALL = `restartWindowHost(win, panes, hadWindowLink);
            if (restart && !globalThis.__plantedRestartAll) {
                globalThis.__plantedRestartAll = true;
                for (const [otherWindow, otherHost] of windowHosts) if (otherWindow !== windowId) otherHost.proc.kill();
                if (serviceHost) serviceHost.proc.kill();
            }
            resolve();`;

/** A folder that launches like the repository does (package.json names dist-main/main.js) with one edit applied to a copy of
 *  main.js. dist-main holds subfolders now (window_host/, service_host/), which `copyFileSync` per entry cannot copy. */
function plantedApp(): string {
  if (process.env.SHAKEOUT_APP) throw new Error("HOST_PLANT does not support SHAKEOUT_APP: the plant edits dist-main/main.js");
  const root = scratchDir("host-isolation-plant-");
  const ui = join(root, "substrate-ui");
  mkdirSync(ui);
  cpSync(join(REPO_ROOT, "dist-main"), join(ui, "dist-main"), { recursive: true });
  const main = join(ui, "dist-main", "main.js");
  const src = readFileSync(main, "utf8");
  if ((src.match(RESTART_SITE) ?? []).length !== 1) throw new Error("plant: the window-host restart is not in dist-main/main.js exactly once; the plant needs its edit point updated");
  writeFileSync(main, src.replace(RESTART_SITE, KILL_ALL));
  cpSync(join(REPO_ROOT, "package.json"), join(ui, "package.json"));
  const skip = new Set(["dist-main", "package.json", ".git", "runs", "dist-electron", "dist-electron-next", "coverage", "reports"]);
  for (const name of readdirSync(REPO_ROOT)) if (!skip.has(name)) symlinkSync(join(REPO_ROOT, name), join(ui, name));
  symlinkSync(join(REPO_ROOT, "..", "substrate"), join(root, "substrate"));
  return ui;
}

// ── the windows ───────────────────────────────────────────────────────────────────────────────────

/** Page-side, in a plain string (tsx wraps named functions in a helper the page lacks): the pane sampler, and a catcher for a
 *  service port posted after the page loaded, which it pings; the host's pong names its pid. */
const PROBES = `(function () {
  window.__samples = [];
  window.__servicePongs = [];
  setInterval(function () {
    for (var p = 1; p <= 2; p++) {
      var c = window.__vm.get(p);
      var s = c ? c.snapshot() : null;
      window.__samples.push({ t: Date.now(), pane: p, n: s ? s.rawEnvelopes.length : -1, conn: s ? s.connection : "none" });
    }
  }, 20);
  window.addEventListener("message", function (ev) {
    var m = ev.data && ev.data.hostPort;
    if (ev.source !== window || !m || m.link !== "service" || ev.ports.length !== 1) return;
    var port = ev.ports[0];
    port.onmessage = function (e) { window.__servicePongs.push({ at: Date.now(), pid: e.data.pid }); };
    port.postMessage({ op: "ping", id: 1, t: 0 });
  });
})()`;

const drain = async (win: Win): Promise<void> => { win.samples.push(...await win.page.evaluate<Sample[]>(`window.__samples.slice(${win.samples.length})`)); };
const pongs = (win: Win): Promise<Pong[]> => win.page.evaluate<Pong[]>("window.__servicePongs");

/** One window, up: its page watched, sized, with its two streaming sessions attached and its editor's workspace read. */
async function bringUpWindow(app: ElectronApplication, page: Page, no: number, ctxParts: { net: Network; steps: Steps }, api: Session, origin: string): Promise<Win> {
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  const id = await bw.evaluate((handle) => (handle as unknown as { id: number }).id);
  await bw.evaluate((handle) => (handle as unknown as { setContentSize(width: number, height: number): void }).setContentSize(1512, 945));
  ctxParts.net.watch(page, origin, no);
  // The editor's file watch is an `events` stream on the window link (sprint 691): Chromium's network carries none of it, so the watch step reads
  // it at the client boundary, which must be watched before the editor opens (sprint 705; this gate installed no tracker, so its six watch steps
  // read an empty list).
  await ctxParts.net.watchClient(page, no);
  const save = () => bw.evaluate((handle) => { (handle as unknown as { webContents: { send(channel: string, payload: unknown): void } }).webContents.send("menu:save", null); });
  const roots = [editorWorkspace(`w${no}`), smallWorkspace(`w${no}p2`)];
  const sessions = await Promise.all(roots.map((root, index) => createSession(api, `isolation-w${no}-p${index + 1}`, root, true)));
  await startStreams(page, api, ctxParts.steps, sessions, `w${no} `, TURNS);
  const root = (await paneState(page, 1))?.workspacePath;
  if (!root) throw new Error(`w${no} pane 1 has no workspace`);
  await page.evaluate(PROBES);
  return { no, id, page, bw, sessions, ctx: { win: page, net: ctxParts.net, steps: ctxParts.steps, save, no }, root, samples: [] };
}

/** File > New Window, as a person makes it. */
async function newWindow(app: ElectronApplication): Promise<Page> {
  const next = app.waitForEvent("window", { timeout: 30_000 });
  await app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-new-window")?.click(); });
  return next;
}

let editorRuns = 0;
/** What a person does in `win`'s editor; every miss is a step of the shared `Steps`, named by `who`. `exercise` is written for one
 *  run in a window, and a second run finds three things it left. The tree rows are drawn only on the files tab, and the run ends
 *  on the search tab. The query is still typed, so filling it again starts no search. And the 100,000-line file's tab is still
 *  open and held among the editor's unsaved buffers, so the search request carries its 7 MB and the daemon refuses it (413,
 *  its 4 MiB body bound). `after` runs with the editor still open: each run clears the query, closes that tab and puts the files
 *  tab back. */
function editorLoad(win: Win, who: string): Promise<void> {
  editorRuns++;
  const ws: Workspace = { root: win.root, session: win.sessions[0], pane: 1, label: `w${win.no} ${who} ${editorRuns}` };
  const reset = async () => {
    await win.page.locator('[data-search-input="query"]').first().fill("");
    await win.page.locator('[data-editor-tab="big.txt"]').first().hover();
    await win.page.locator('[data-editor-tab-close="big.txt"]').first().click();
    await win.page.locator('[data-editor-left-tab="files"]').first().click();
  };
  return exercise({ ...win.ctx, after: reset }, ws);
}

// ── reading the samples ───────────────────────────────────────────────────────────────────────────

/** The longest time in [from, to] with no new envelope in one pane; the open end counts. */
function longestGap(win: Win, pane: number, from: number, to: number): number {
  const mine = win.samples.filter((sample) => sample.pane === pane && sample.t >= from && sample.t <= to);
  if (mine.length === 0) return Infinity;
  let last = mine[0].t;
  let prev = mine[0].n;
  let worst = 0;
  for (const sample of mine) {
    if (sample.n > prev) { worst = Math.max(worst, sample.t - last); last = sample.t; }
    prev = Math.max(prev, sample.n);
  }
  return Math.max(worst, to - last);
}

interface Recovery { reconnectingAt: number | null; connectedAt: number | null; grewAt: number | null }
/** After `since`: when the pane first left connected, when it was connected again, and when it next held more envelopes. */
function recovery(win: Win, pane: number, since: number): Recovery {
  const mine = win.samples.filter((sample) => sample.pane === pane && sample.t >= since);
  const lost = mine.findIndex((sample) => sample.conn !== String(PaneDrawnConnection.CONNECTED));
  const back = lost < 0 ? -1 : mine.findIndex((sample, index) => index > lost && sample.conn === String(PaneDrawnConnection.CONNECTED));
  const grew = back < 0 ? -1 : mine.findIndex((sample, index) => index > back && sample.n > mine[back].n);
  return { reconnectingAt: lost < 0 ? null : mine[lost].t, connectedAt: back < 0 ? null : mine[back].t, grewAt: grew < 0 ? null : mine[grew].t };
}

// ── one kill ──────────────────────────────────────────────────────────────────────────────────────

/** Window 1's panes are connected again and holding more envelopes, within RECOVER_BOUND of the kill. */
async function window1Back(win: Win, kill: Kill, steps: Steps): Promise<void> {
  await steps.step(`${kill.kind}: window 1's panes reconnect and resume within ${RECOVER_BOUND} ms`, RECOVER_BOUND, async () => {
    await until("both panes connected again with more envelopes", RECOVER_BOUND, async () => { await drain(win); return PANES.map((pane) => recovery(win, pane, kill.at)); },
      (all) => all.every((one) => one.grewAt !== null));
  });
}

/** Every window's page has been given a service port whose host answers with a pid other than the killed one. */
async function servicePortsBack(wins: Win[], kill: Kill, steps: Steps): Promise<void> {
  await steps.step(`${kill.kind}: every window gets a service port from the new host within ${RECOVER_BOUND} ms`, RECOVER_BOUND, async () => {
    for (const win of wins) {
      await until(`w${win.no} service port answered`, RECOVER_BOUND, () => pongs(win), (list) => list.some((pong) => pong.pid !== kill.pid && pong.at >= kill.at));
    }
  });
}

/** Window 2's gaps: the largest gap of either pane before the kill (all samples since the panes attached) sets the bound (that plus
 *  GAP_MARGIN); the largest of each pane in the AROUND_AFTER ms after the kill must not pass it. Both panes carry the same stream
 *  shape, so each lends the other its sample. Both numbers are in the step's name and verdict. */
function cadenceVerdicts(win: Win, kill: Kill, steps: Steps): string {
  const before = Math.max(...PANES.map((pane) => longestGap(win, pane, -Infinity, kill.at)));
  const bound = Math.max(before, STREAM_STEP_MS) + GAP_MARGIN;
  const parts: string[] = [];
  for (const pane of PANES) {
    const after = longestGap(win, pane, kill.at, kill.at + AROUND_AFTER);
    parts.push(`pane ${pane} ${after} ms`);
    steps.verdicts.push({ name: `${kill.kind}: w${win.no} pane ${pane} longest gap between envelopes, ${after} ms after the kill against ${before} ms before it`, bound, ms: after, ok: after <= bound, why: `${after} ms between envelopes after the kill; the time before it held ${before} ms, so the bound is max(${before}, ${STREAM_STEP_MS}) + ${GAP_MARGIN} = ${bound} ms`, streams: "" });
  }
  return `${parts.join(", ")} after the kill against ${before} ms before it (bound ${bound} ms)`;
}

/** Kills one host and waits for what recovers. Window 2's editor is under load when a window host dies. */
async function kill(launch: Launch, wins: [Win, Win], kind: KillKind, steps: Steps): Promise<Kill> {
  const [one, two] = wins;
  const pid = hostPid(launch, kind, one.id);
  const load = isWindowKind(kind) ? editorLoad(two, kind) : Promise.resolve();
  await sleep(LOAD_HEAD_START);
  const done: Kill = { kind, signal: SIGNALS[kind], at: Date.now(), pid, until: Infinity };
  process.kill(pid, done.signal);
  console.log(`window_host_isolation: ${describe(done)}`);
  if (isWindowKill(done)) await window1Back(one, done, steps);
  else await servicePortsBack(wins, done, steps);
  // Sprint 712: the editors' watches run in the service host now, over each window host's own link to it. A service host that came back with no link
  // would leave every tree without refresh, so each window's editor is used again: a file written on disk must show in its tree.
  if (!isWindowKill(done)) await Promise.all(wins.map((win) => editorLoad(win, `${kind} back`)));
  await load;
  if (isWindowKill(done)) await editorLoad(one, `${kind} back`);
  await sleep(Math.max(0, done.at + AROUND_AFTER + 300 - Date.now()));
  await Promise.all(wins.map(drain));
  if (isWindowKill(done)) console.log(`window_host_isolation:   window 2 longest gap between envelopes: ${cadenceVerdicts(two, done, steps)}`);
  for (const pane of PANES) console.log(`window_host_isolation:   window 1 pane ${pane}: ${JSON.stringify(recovery(one, pane, done.at))} (kill at ${done.at})`);
  return done;
}

// ── what main's trace and the windows' traces say after the run ───────────────────────────────────

interface Seqs { batches: number; envelopes: number; lastSeq: number; gaps: number; dups: number }
/** One pane's STREAM_BATCH_FOLDED records over the whole run: do they run on from where each left off? */
function seqRun(window: Rec[], pane: number): Seqs {
  const run: Seqs = { batches: 0, envelopes: 0, lastSeq: -1, gaps: 0, dups: 0 };
  let next = -1;
  for (const rec of named(window, Signal.STREAM_BATCH_FOLDED).filter((one) => one.pane_id === pane)) {
    const { count, first_seq: first, last_seq: last } = rec.payload;
    run.batches++;
    run.envelopes += count;
    if (next >= 0 && first > next) run.gaps += first - next;
    if (next >= 0 && first < next) run.dups += next - first;
    next = Math.max(next, last + 1);
    run.lastSeq = Math.max(run.lastSeq, last);
  }
  return run;
}

const sameSet = (found: (number | undefined)[], want: number[]): boolean => JSON.stringify([...found].sort()) === JSON.stringify([...want].sort());

/** Window `one`'s host stopped once in the range, crashed, with the killed pid; no other window's host did. */
function stoppedFindings(stopped: Rec<Signal.WINDOW_HOST_STOPPED>[], one: number, kill: Kill): string[] {
  const [rec] = stopped;
  const good = stopped.length === 1 && rec.payload.window_id === one && rec.payload.pid === kill.pid && rec.payload.reason === WindowHostStoppedReason.CRASHED;
  return good ? [] : [`WINDOW_HOST_STOPPED was ${JSON.stringify(stopped.map((one_) => one_.payload))}, expected window ${one} pid ${kill.pid} crashed, once`];
}

/** Window `one`'s host started once in the range, restarted, with a pid other than the killed one. */
function startedFindings(started: Rec<Signal.WINDOW_HOST_STARTED>[], one: number, kill: Kill): string[] {
  const [rec] = started;
  const good = started.length === 1 && rec.payload.window_id === one && rec.payload.reason === WindowHostStartedReason.RESTARTED && rec.payload.pid !== kill.pid;
  return good ? [] : [`WINDOW_HOST_STARTED was ${JSON.stringify(started.map((one_) => one_.payload))}, expected window ${one}, restarted, a new pid, once`];
}

/** The stop and the start of window `one`'s host in a kill's range, the stop first, and no other window's host. */
function hostPairFindings(main: Rec[], one: number, kill: Kill): string[] {
  const [from, to] = [kill.at - CLOCK_SLACK, kill.until];
  const stopped = named(main, Signal.WINDOW_HOST_STOPPED, from, to);
  const started = named(main, Signal.WINDOW_HOST_STARTED, from, to);
  const problems = [...stoppedFindings(stopped, one, kill), ...startedFindings(started, one, kill)];
  if (problems.length === 0 && stopped[0].proc_seq > started[0].proc_seq) problems.push("WINDOW_HOST_STARTED came before WINDOW_HOST_STOPPED");
  return problems;
}

/** A window host kill, in main.jsonl: window 1's host stops and a new one starts; no other host does; the panes' two ports close
 *  and open again for window 1 only. */
function windowKillFindings(main: Rec[], one: number, kill: Kill): string[] {
  const [from, to] = [kill.at - CLOCK_SLACK, kill.until];
  const problems = hostPairFindings(main, one, kill);
  const service = [...named(main, Signal.SERVICE_HOST_STOPPED, from, to), ...named(main, Signal.SERVICE_HOST_STARTED, from, to)];
  if (service.length > 0) problems.push(`the service host was touched: ${service.map((rec) => rec.name).join(", ")}`);
  // A window host's ports are its panes' (pane_id) and, since sprint 689, its window's own link (window_id, no pane_id).
  // Sprint 712: the window host's link to the service host (host_link, window_id) is a third kind; it ends with the host and is made again.
  const closed = named(main, Signal.PORT_CLOSED, from, to), opened = named(main, Signal.PORT_OPENED, from, to);
  const closedLinks = closed.filter((rec) => rec.payload.host === PortClosedHost.HOST_LINK), openedLinks = opened.filter((rec) => rec.payload.host === PortOpenedHost.HOST_LINK);
  const closedPorts = closed.filter((rec) => rec.payload.host !== PortClosedHost.HOST_LINK), openedPorts = opened.filter((rec) => rec.payload.host !== PortOpenedHost.HOST_LINK);
  const ofPane = (rec: Rec<Signal.PORT_CLOSED> | Rec<Signal.PORT_OPENED>) => rec.payload.pane_id !== undefined;
  problems.push(...portFindings(closedPorts.filter(ofPane), openedPorts.filter(ofPane), PortClosedHost.WINDOW_HOST, PortOpenedHost.WINDOW_HOST, [one], "pane_id", PANES));
  problems.push(...portFindings(closedPorts.filter((rec) => !ofPane(rec)), openedPorts.filter((rec) => !ofPane(rec)), PortClosedHost.WINDOW_HOST, PortOpenedHost.WINDOW_HOST, [one], "window_id", [one]));
  problems.push(...portFindings(closedLinks, openedLinks, PortClosedHost.HOST_LINK, PortOpenedHost.HOST_LINK, [one], "window_id", [one]));
  if (closedPorts.length > 0 && openedPorts.length > 0 && Math.max(...closedPorts.map((rec) => rec.proc_seq)) > Math.min(...openedPorts.map((rec) => rec.proc_seq))) problems.push("a PORT_OPENED came before the last PORT_CLOSED (panes and window link together)");
  return problems;
}

/** Ports in a kill's range: the right host kind, host_restarted, for the named windows only and one port per named key. */
function portFindings(closed: Rec<Signal.PORT_CLOSED>[], opened: Rec<Signal.PORT_OPENED>[], closedHost: PortClosedHost, openedHost: PortOpenedHost, windows: number[], key: "pane_id" | "window_id", keys: number[]): string[] {
  const problems: string[] = [];
  const closeOk = closed.every((rec) => rec.payload.host === closedHost && rec.payload.reason === PortClosedReason.HOST_RESTARTED && windows.includes(rec.window_id ?? -1));
  const openOk = opened.every((rec) => rec.payload.host === openedHost && rec.payload.reason === PortOpenedReason.HOST_RESTARTED && windows.includes(rec.window_id ?? -1));
  if (!closeOk || !sameSet(closed.map((rec) => rec.payload[key]), keys)) problems.push(`PORT_CLOSED was ${JSON.stringify(closed.map((rec) => [rec.window_id, rec.payload]))}, expected ${closedHost} host_restarted for window(s) ${windows.join(",")} ${key} ${keys.join(",")} only`);
  if (!openOk || !sameSet(opened.map((rec) => rec.payload[key]), keys)) problems.push(`PORT_OPENED was ${JSON.stringify(opened.map((rec) => [rec.window_id, rec.payload]))}, expected ${openedHost} host_restarted for window(s) ${windows.join(",")} ${key} ${keys.join(",")} only`);
  if (closed.length > 0 && opened.length > 0 && Math.max(...closed.map((rec) => rec.proc_seq)) > Math.min(...opened.map((rec) => rec.proc_seq))) problems.push("a PORT_OPENED came before the last PORT_CLOSED");
  return problems;
}

/** The service host kill, in main.jsonl: the service host stops (crashed) and a new one starts (restarted); no window host does;
 *  each window's service port closes and opens again. */
function serviceKillFindings(main: Rec[], windows: number[], kill: Kill): string[] {
  const [from, to] = [kill.at - CLOCK_SLACK, kill.until];
  const stopped = named(main, Signal.SERVICE_HOST_STOPPED, from, to);
  const started = named(main, Signal.SERVICE_HOST_STARTED, from, to);
  const problems: string[] = [];
  if (stopped.length !== 1 || stopped[0].payload.pid !== kill.pid || stopped[0].payload.reason !== ServiceHostStoppedReason.CRASHED) problems.push(`SERVICE_HOST_STOPPED was ${JSON.stringify(stopped.map((rec) => rec.payload))}, expected pid ${kill.pid} crashed, once`);
  if (started.length !== 1 || started[0].payload.reason !== ServiceHostStartedReason.RESTARTED || started[0].payload.pid === kill.pid) problems.push(`SERVICE_HOST_STARTED was ${JSON.stringify(started.map((rec) => rec.payload))}, expected restarted, a new pid, once`);
  const windowHosts = [...named(main, Signal.WINDOW_HOST_STOPPED, from, to), ...named(main, Signal.WINDOW_HOST_STARTED, from, to)];
  if (windowHosts.length > 0) problems.push(`a window host was touched: ${windowHosts.map((rec) => `${rec.name} window ${String(rec.payload.window_id)}`).join(", ")}`);
  const closed = named(main, Signal.PORT_CLOSED, from, to), opened = named(main, Signal.PORT_OPENED, from, to);
  problems.push(...portFindings(closed.filter((rec) => rec.payload.host !== PortClosedHost.HOST_LINK), opened.filter((rec) => rec.payload.host !== PortOpenedHost.HOST_LINK), PortClosedHost.SERVICE_HOST, PortOpenedHost.SERVICE_HOST, windows, "window_id", windows));
  // Sprint 712: each window's host link, between its window host and the service host, closes with the service host and opens again to the new one.
  problems.push(...portFindings(closed.filter((rec) => rec.payload.host === PortClosedHost.HOST_LINK), opened.filter((rec) => rec.payload.host === PortOpenedHost.HOST_LINK), PortClosedHost.HOST_LINK, PortOpenedHost.HOST_LINK, windows, "window_id", windows));
  return problems;
}

/** Window 1's two panes in one kill's range: STREAM_RECONNECTING once, then STREAM_ATTACHED once, within RECOVER_BOUND of the kill. */
function paneTraceFindings(window1: Rec[], kill: Kill): string[] {
  const [from, to] = [kill.at - CLOCK_SLACK, kill.until];
  const problems: string[] = [];
  for (const pane of PANES) {
    const lost = named(window1, Signal.STREAM_RECONNECTING, from, to).filter((rec) => rec.pane_id === pane);
    const back = named(window1, Signal.STREAM_ATTACHED, from, to).filter((rec) => rec.pane_id === pane);
    if (lost.length !== 1 || back.length !== 1) problems.push(`pane ${pane} drew STREAM_RECONNECTING ${lost.length} time(s) and STREAM_ATTACHED ${back.length}, expected once each`);
    else if (at(back[0]) - kill.at > RECOVER_BOUND || back[0].proc_seq < lost[0].proc_seq) problems.push(`pane ${pane}'s STREAM_ATTACHED came ${at(back[0]) - kill.at} ms after the kill, or before its STREAM_RECONNECTING`);
  }
  return problems;
}

/** The whole run's trace against the claim. */
function traceFindings(launch: Launch, wins: [Win, Win], kills: Kill[]): { problems: string[]; seen: string[] } {
  const [one, two] = wins;
  const main = readRecs(launch, "main.jsonl");
  const window1 = readRecs(launch, `window-${one.id}.jsonl`);
  const window2 = readRecs(launch, `window-${two.id}.jsonl`);
  const problems: string[] = [];
  for (const entry of kills) {
    const found = isWindowKill(entry) ? [...windowKillFindings(main, one.id, entry), ...paneTraceFindings(window1, entry)] : serviceKillFindings(main, [one.id, two.id], entry);
    problems.push(...found.map((message) => `${entry.kind}: ${message}`));
  }
  // Window 2 is judged from the launch to the end of the last kill (`until`, taken before `app.close()`). The quit is not a host's death: main
  // ends the daemon first, the daemon exits once its sweep has ended every session, and a stream whose thread had not yet polled the record's
  // RunFinalised ends without its `end` event, so every pane of every window draws STREAM_RECONNECTING as the daemon goes (sprint 705: window 2's
  // two at t=36.413, 112 ms after SERVER_STOPPED and 1 ms before SERVER_EXITED, with window 1's two; none at any of the three kills). It is
  // counted and printed below, not judged.
  const judgedTo = kills[kills.length - 1].until;
  const lost2 = named(window2, Signal.STREAM_RECONNECTING, -Infinity, judgedTo).length;
  if (lost2 > 0) problems.push(`window 2 drew STREAM_RECONNECTING ${lost2} time(s) before the quit`);
  const atQuit = [["window 1", window1], ["window 2", window2]].map(([label, recs]) => `${label as string} ${named(recs as Rec[], Signal.STREAM_RECONNECTING, judgedTo).length}`).join(", ");
  const seen: string[] = [`STREAM_RECONNECTING at the quit, after the last kill (the daemon's exit, not judged): ${atQuit}`];
  for (const [label, recs] of [["window 1", window1], ["window 2", window2]] as const) {
    for (const pane of PANES) {
      const run = seqRun(recs, pane);
      seen.push(`${label} pane ${pane}: ${run.batches} batches, ${run.envelopes} envelopes to seq ${run.lastSeq}, ${run.gaps} gap(s), ${run.dups} duplicate(s)`);
      if (run.gaps > 0 || run.dups > 0 || run.envelopes !== run.lastSeq + 1) problems.push(`${label} pane ${pane}'s envelopes were not contiguous: ${JSON.stringify(run)}`);
    }
  }
  seen.push(`main: ${named(main, Signal.WINDOW_HOST_STARTED).length} WINDOW_HOST_STARTED, ${named(main, Signal.WINDOW_HOST_STOPPED).length} WINDOW_HOST_STOPPED, ${named(main, Signal.SERVICE_HOST_STARTED).length} SERVICE_HOST_STARTED, ${named(main, Signal.SERVICE_HOST_STOPPED).length} SERVICE_HOST_STOPPED, ${named(main, Signal.PORT_OPENED).length} PORT_OPENED, ${named(main, Signal.PORT_CLOSED).length} PORT_CLOSED`);
  return { problems, seen };
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

const KILLS: KillKind[] = PLANT ? ["window-term"] : ["window-term", "window-kill", "service-kill"];

async function run(app: ElectronApplication, launch: Launch, steps: Steps): Promise<{ problems: string[]; seen: string[] }> {
  const first = await app.firstWindow({ timeout: 30_000 });
  await waitForApp(first);
  const origin = new URL(first.url()).origin;
  const api = sessionApi(origin);
  const parts = { net: new Network(), steps };
  const one = await bringUpWindow(app, first, 1, parts, api, origin);
  const two = await bringUpWindow(app, await newWindow(app), 2, parts, api, origin);
  const wins: [Win, Win] = [one, two];
  await Promise.all(wins.map((win) => editorLoad(win, "before any kill")));
  console.log(`window_host_isolation: two windows of two streaming panes, each editor exercised; main's hosts: window 1 pid ${hostPid(launch, "window-term", one.id)}, window 2 pid ${hostPid(launch, "window-term", two.id)}, service pid ${hostPid(launch, "service-kill", 0)}`);
  const kills: Kill[] = [];
  for (const kind of KILLS) {
    const done = await kill(launch, wins, kind, steps);
    const last = kills[kills.length - 1];
    if (last) last.until = done.at - CLOCK_SLACK;
    kills.push(done);
  }
  kills[kills.length - 1].until = Date.now();
  await reportTracker("window_host_isolation", parts.net, steps, [one.no, two.no], null);
  await app.close();
  const found = traceFindings(launch, wins, kills);
  const missed = steps.verdicts.filter((entry) => !entry.ok).map((entry) => `${entry.name} (bound ${entry.bound} ms): ${entry.why}`);
  return { problems: [...missed, ...found.problems], seen: found.seen };
}

function report(result: { problems: string[]; seen: string[] }, steps: Steps): number {
  const planted = PLANT ? ` (planted ${PLANT}${result.problems.length > 0 ? ", detected as intended" : ": NOT DETECTED"})` : "";
  console.log("window_host_isolation: step | bound ms | took ms | verdict");
  for (const entry of steps.verdicts) console.log(`  ${entry.name} | ${entry.bound} | ${entry.ms} | ${entry.ok ? "ok" : `MISSED: ${entry.why}`}`);
  for (const line of result.seen) console.log(`  ${line}`);
  if (result.problems.length === 0) {
    console.log(`window_host_isolation: ${PLANT ? "FAIL" : "ok"}${planted} — ${KILLS.length} kill(s) held; window 2 never reconnected, window 1 resumed with no gap and no duplicate, the hosts' tags and ports named window 1 only`);
    return PLANT ? 3 : 0;
  }
  console.error(`window_host_isolation: FAIL${planted} — ${result.problems.length} finding(s)`);
  for (const problem of result.problems) console.error(`  ${problem}`);
  return 1;
}

async function main(): Promise<void> {
  if (!PLANTS.includes(PLANT)) { console.error(`window_host_isolation: HOST_PLANT must be one of ${PLANTS.filter(Boolean).join(", ")}`); process.exit(2); }
  if (TURNS !== "node" && TURNS !== "window") { console.error(`window_host_isolation: HOST_TURNS=${String(process.env.HOST_TURNS)}: "node" or "window"`); process.exit(2); }
  const launch = launchArgs();
  const ui = PLANT ? plantedApp() : null;
  const options = { ...launch.options, args: ui ? [ui, ...launch.options.args.slice(1)] : launch.options.args };
  const app = await electron.launch({ ...options, timeout: 60_000 });
  const steps = new Steps();
  let code = 2;
  try {
    code = report(await run(app, launch, steps), steps);
  } catch (err) {
    console.error(`window_host_isolation: FAIL (no verdict) — ${(err as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
