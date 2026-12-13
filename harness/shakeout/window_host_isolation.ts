// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One host's death harms no other window (sprint 668; connection-architecture refactor, stage 3,
// milestone 1).
//
// Main forks a window host for each window and one service host for the app (electron/main.ts,
// sprints 677 and 678), and restarts a host that ends on its own: a window's host for that window
// only, the service host for every window that had a service port (sprint 682). This gate holds
// that claim in the running app, in the shape the app is used in: two windows, each with two
// streaming panes (a bash that prints a line every 0.2 s) and an editor on a workspace of its own,
// and what a person does in that editor (library/editor_load_exercise.ts `exercise`).
//
// What it does, in order, in one launch:
//   0. Both windows come up; each editor is exercised once, so a later miss is not a setup miss.
//   1. Kill 1, SIGTERM to window 1's host. While window 2's editor is exercised (a read, a save, a
//      100,000-line file, a watch change, a search), then window 1's editor again once its panes
//      are back.
//   2. Kill 2, SIGKILL to window 1's host (the restarted one), the same way.
//   3. Kill 3, SIGKILL to the service host. Every window must be given a service port from the new
//      host, and (sprint 712) a new host link between its window host and the new service host,
//      which the editors prove by the tree showing a file written after the kill.
//
// What it asserts, each against its bound:
//   - Window 2, around each window-host kill: neither pane has a gap between envelopes, in the 4 s
//     after the kill, larger than either pane's largest gap before it (all samples since the panes
//     attached) plus 250 ms (the page's own count, sampled every 20 ms; both numbers are printed),
//     window 2's editor steps all settle in their 5 s bounds, and its trace holds no
//     STREAM_RECONNECTING from the launch to the end of the last kill (the quit is the daemon's
//     exit and draws one in every pane; it is printed, not judged).
//   - Window 1: each pane draws STREAM_RECONNECTING, then is connected again within 5 s of the
//     kill, and each pane's STREAM_BATCH_FOLDED records over the whole run run on from seq 0 with
//     no gap and no duplicate, so the stream resumed by `since_seq` and replayed nothing. Its
//     editor answers again.
//   - main.jsonl, per kill: WINDOW_HOST_STOPPED (reason crashed, the killed pid) then
//     WINDOW_HOST_STARTED (reason restarted, another pid) for window 1 and for no other window, no
//     SERVICE_HOST_* tag, and PORT_CLOSED then PORT_OPENED (host_restarted) for window 1's two
//     panes and for window 1's own window-level link (sprint 689) only. Kill 3 mirrors it for
//     SERVICE_HOST_* and each window's service port, with no WINDOW_HOST_* tag, and each window's
//     page receives a service port whose host answers with the new pid.
//   - No INVARIANT_BROKEN in main.jsonl (library/launch.ts `launchArgs` fails the gate at cleanup
//     on one).
//
// Plant (HOST_PLANT=restart-all; the gate must fail and exits 1 when it does, 3 when it does not):
// a scratch copy of the compiled main (dist-main/) in which a window host that ends on its own also
// kills every other window host and the service host, once. The working tree is not edited; the
// copy is made at run time, as health_nav_characterization.ts makes its own. Only kill 1 runs.
// Window 2's panes then reconnect, which breaks its cadence bound and its trace checks.
//
// HOST_TURNS=node|window: who starts the streaming turns (library/streaming_sessions.ts TurnStart);
// default node. With `window` each running turn's POST stays open beside its stream, and today's
// renderer pool of six connections starves both editors before any kill (the pool stage 4 removes,
// as in card 664 round 2); the gate then fails on the editor steps, not on isolation.
//
// Emits (reads): WINDOW_HOST_STARTED, WINDOW_HOST_STOPPED, SERVICE_HOST_STARTED,
// SERVICE_HOST_STOPPED, PORT_OPENED, PORT_CLOSED, STREAM_ATTACHED, STREAM_RECONNECTING,
// STREAM_BATCH_FOLDED, INVARIANT_BROKEN. No tag is added. Run from substrate-ui/: npm run
// gate:host-isolation. Exit 0 held; 1 not held; 2 the run itself failed. SHAKEOUT_APP does not
// support the plant.

import {
  _electron as electron,
  type ElectronApplication,
  type JSHandle,
  type Page,
} from "playwright";
import { PaneDrawnConnection, Signal } from "../../electron/signals.gen";
import { launchArgs, type Launch } from "../library/launch";
import { openNewWindow, setHandleContentSize } from "../library/main_process_driving";
import { plantedApp } from "../library/planted_host";
import { waitForApp } from "../library/window_reading";
import { daemonAt } from "../library/daemon_client";
import {
  editorWorkspace,
  exercise,
  type Ctx,
  type Workspace,
} from "../library/editor_load_exercise";
import { paneState } from "../library/pane_driving";
import { Network, reportTracker } from "../library/request_tracker";
import { Steps, pollUntil, sleep } from "../library/step_verdicts";
import {
  createSession,
  smallWorkspace,
  startStreams,
  type Session,
  type TurnStart,
} from "../library/streaming_sessions";
import {
  CLOCK_SLACK,
  PANES,
  RECOVER_BOUND,
  isWindowKill,
  isWindowKind,
  named,
  readRecs,
  traceFindings,
  type Kill,
  type KillKind,
} from "./host_isolation_trace";

const PLANT = process.env.HOST_PLANT ?? "";
const PLANTS = ["", "restart-all"];
const TURNS = (process.env.HOST_TURNS ?? "node") as TurnStart;
/** How far above its own pre-kill maximum a gap of window 2's pane may reach after a kill. Window
 *  2's cadence is measured, not assumed: a healthy pane already shows gaps near 420 to 440 ms (the
 *  streaming turn yields envelopes in 0.4 s steps) and more under load, so a fixed bound a few tens
 *  of ms above that fails on load alone. */
const GAP_MARGIN = 250;
/** The streaming turn's own longest step between batches (lines every 0.2 s, folded in steps of up
 *  to 0.4 s): the floor of the reference gap, so a run whose pre-kill samples held only 0.2 s steps
 *  is not judged against a bound its own healthy cadence can pass. */
const STREAM_STEP_MS = 400;
/** The stretch after a kill in which window 2's gaps are judged. */
const AROUND_AFTER = 4_000;
/** A kill is made this long after window 2's editor load starts, so the load is under way when the
 * host dies. */
const LOAD_HEAD_START = 700;

// ── what the page and the trace hold
// ──────────────────────────────────────────────────────────────

/** One reading of a pane: when, how many envelopes the controller holds, and its connection state.
 */
interface Sample {
  t: number;
  pane: number;
  n: number;
  conn: string;
}
interface Pong {
  at: number;
  pid: number;
}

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

// ── the kills
// ─────────────────────────────────────────────────────────────────────────────────────

const SIGNALS: Record<KillKind, Kill["signal"]> = {
  "window-term": "SIGTERM",
  "window-kill": "SIGKILL",
  "service-kill": "SIGKILL",
};
const describe = (kill: Kill): string =>
  `${kill.signal} to the ${isWindowKill(kill) ? "window 1" : "service"} host, pid ${kill.pid}`;

/** The pid of the latest host of that kind main started, from its trace as written so far. */
function hostPid(launch: Launch, kind: KillKind, windowId: number): number {
  const main = readRecs(launch, "main.jsonl");
  const pids =
    kind === "service-kill"
      ? named(main, Signal.SERVICE_HOST_STARTED).map((rec) => rec.payload.pid)
      : named(main, Signal.WINDOW_HOST_STARTED)
          .filter((rec) => rec.payload.window_id === windowId)
          .map((rec) => rec.payload.pid);
  const pid = pids[pids.length - 1];
  if (pid === undefined) throw new Error(`no ${kind} host pid in main.jsonl`);
  return pid;
}
// ── the planted copy of main.js
// ───────────────────────────────────────────────────────────────────

/** The line in the compiled main where a window host that ended on its own is replaced. */
const RESTART_SITE = /restartWindowHost\(win, panes, hadWindowLink\);/g;
/** What the plant adds after that restart: kill every other window host and the service host, once.
 *  Each ends on its own (main did not stop it), so main restarts each as it does a host that
 *  crashed. */
const KILL_ALL = `restartWindowHost(win, panes, hadWindowLink);
            if (restart && !globalThis.__plantedRestartAll) {
                globalThis.__plantedRestartAll = true;
                for (const otherWindow of (0, window_hosts_1.windowHostIds)()) if (otherWindow !== windowId) (0, window_hosts_1.windowHostOf)(otherWindow).proc.kill();
                const service = (0, service_host_1.currentServiceHost)();
                if (service) service.proc.kill();
            }`;

function plantedHost(): string {
  return plantedApp({
    variable: "HOST_PLANT",
    prefix: "host-isolation-plant-",
    file: "main/application.js",
    edit: (src) => {
      if ((src.match(RESTART_SITE) ?? []).length !== 1)
        throw new Error(
          "plant: the window-host restart is not in dist-main/main/application.js exactly once; the plant needs its edit point updated",
        );
      return src.replace(RESTART_SITE, KILL_ALL);
    },
  });
}

// ── the windows
// ───────────────────────────────────────────────────────────────────────────────────

/** Page-side, in a plain string (tsx wraps named functions in a helper the page lacks): the pane
 *  sampler, and a catcher for a service port posted after the page loaded, which it pings; the
 *  host's pong names its pid. */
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

const drain = async (win: Win): Promise<void> => {
  win.samples.push(
    ...(await win.page.evaluate<Sample[]>(`window.__samples.slice(${win.samples.length})`)),
  );
};
const pongs = (win: Win): Promise<Pong[]> => win.page.evaluate<Pong[]>("window.__servicePongs");

/** One window, up: its page watched, sized, with its two streaming sessions attached and its
 * editor's workspace read. */
async function bringUpWindow(
  app: ElectronApplication,
  page: Page,
  no: number,
  ctxParts: { net: Network; steps: Steps },
  api: Session,
  origin: string,
): Promise<Win> {
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  const id = await bw.evaluate((handle) => (handle as unknown as { id: number }).id);
  await setHandleContentSize(bw);
  ctxParts.net.watch(page, origin, no);
  // The editor's file watch is an `events` stream on the window link (sprint 691): Chromium's
  // network carries none of it, so the watch step reads it at the client boundary, which must be
  // watched before the editor opens (sprint 705; this gate installed no tracker, so its six watch
  // steps read an empty list).
  await ctxParts.net.watchClient(page, no);
  const save = () =>
    bw.evaluate((handle) => {
      (
        handle as unknown as { webContents: { send(channel: string, payload: unknown): void } }
      ).webContents.send("menu:save", null);
    });
  const roots = [editorWorkspace(`w${no}`), smallWorkspace(`w${no}p2`)];
  const sessions = await Promise.all(
    roots.map((root, index) => createSession(api, `isolation-w${no}-p${index + 1}`, root, true)),
  );
  await startStreams(page, api, ctxParts.steps, sessions, `w${no} `, TURNS);
  const root = (await paneState(page, 1))?.workspacePath;
  if (!root) throw new Error(`w${no} pane 1 has no workspace`);
  await page.evaluate(PROBES);
  return {
    no,
    id,
    page,
    bw,
    sessions,
    ctx: { win: page, net: ctxParts.net, steps: ctxParts.steps, save, no },
    root,
    samples: [],
  };
}

let editorRuns = 0;
/** What a person does in `win`'s editor; every miss is a step of the shared `Steps`, named by
 *  `who`. `exercise` is written for one run in a window, and a second run finds three things it
 *  left. The tree rows are drawn only on the files tab, and the run ends on the search tab. The
 *  query is still typed, so filling it again starts no search. And the 100,000-line file's tab is
 *  still open and held among the editor's unsaved buffers, so the search request carries its 7 MB
 *  and the daemon refuses it (413, its 4 MiB body bound). `after` runs with the editor still open:
 *  each run clears the query, closes that tab and puts the files tab back. */
function editorLoad(win: Win, who: string): Promise<void> {
  editorRuns++;
  const ws: Workspace = {
    root: win.root,
    session: win.sessions[0],
    pane: 1,
    label: `w${win.no} ${who} ${editorRuns}`,
  };
  const reset = async () => {
    await win.page.locator('[data-search-input="query"]').first().fill("");
    await win.page.locator('[data-editor-tab="big.txt"]').first().hover();
    await win.page.locator('[data-editor-tab-close="big.txt"]').first().click();
    await win.page.locator('[data-editor-left-tab="files"]').first().click();
  };
  return exercise({ ...win.ctx, after: reset }, ws);
}

// ── reading the samples
// ───────────────────────────────────────────────────────────────────────────

/** The longest time in [from, to] with no new envelope in one pane; the open end counts. */
function longestGap(win: Win, pane: number, from: number, to: number): number {
  const mine = win.samples.filter(
    (sample) => sample.pane === pane && sample.t >= from && sample.t <= to,
  );
  if (mine.length === 0) return Infinity;
  let last = mine[0].t;
  let prev = mine[0].n;
  let worst = 0;
  for (const sample of mine) {
    if (sample.n > prev) {
      worst = Math.max(worst, sample.t - last);
      last = sample.t;
    }
    prev = Math.max(prev, sample.n);
  }
  return Math.max(worst, to - last);
}

interface Recovery {
  reconnectingAt: number | null;
  connectedAt: number | null;
  grewAt: number | null;
}
/** After `since`: when the pane first left connected, when it was connected again, and when it next
 * held more envelopes. */
function recovery(win: Win, pane: number, since: number): Recovery {
  const mine = win.samples.filter((sample) => sample.pane === pane && sample.t >= since);
  const lost = mine.findIndex((sample) => sample.conn !== String(PaneDrawnConnection.CONNECTED));
  const back =
    lost < 0
      ? -1
      : mine.findIndex(
          (sample, index) => index > lost && sample.conn === String(PaneDrawnConnection.CONNECTED),
        );
  const grew =
    back < 0 ? -1 : mine.findIndex((sample, index) => index > back && sample.n > mine[back].n);
  return {
    reconnectingAt: lost < 0 ? null : mine[lost].t,
    connectedAt: back < 0 ? null : mine[back].t,
    grewAt: grew < 0 ? null : mine[grew].t,
  };
}

// ── one kill
// ──────────────────────────────────────────────────────────────────────────────────────

/** Window 1's panes are connected again and holding more envelopes, within RECOVER_BOUND of the
 * kill. */
async function window1Back(win: Win, kill: Kill, steps: Steps): Promise<void> {
  await steps.step(
    `${kill.kind}: window 1's panes reconnect and resume within ${RECOVER_BOUND} ms`,
    RECOVER_BOUND,
    async () => {
      await pollUntil(
        "both panes connected again with more envelopes",
        RECOVER_BOUND,
        async () => {
          await drain(win);
          return PANES.map((pane) => recovery(win, pane, kill.at));
        },
        (all) => all.every((one) => one.grewAt !== null),
      );
    },
  );
}

/** Every window's page has been given a service port whose host answers with a pid other than the
 * killed one. */
async function servicePortsBack(wins: Win[], kill: Kill, steps: Steps): Promise<void> {
  await steps.step(
    `${kill.kind}: every window gets a service port from the new host within ${RECOVER_BOUND} ms`,
    RECOVER_BOUND,
    async () => {
      for (const win of wins) {
        await pollUntil(
          `w${win.no} service port answered`,
          RECOVER_BOUND,
          () => pongs(win),
          (list) => list.some((pong) => pong.pid !== kill.pid && pong.at >= kill.at),
        );
      }
    },
  );
}

/** Window 2's gaps: the largest gap of either pane before the kill (all samples since the panes
 *  attached) sets the bound (that plus GAP_MARGIN); the largest of each pane in the AROUND_AFTER ms
 *  after the kill must not pass it. Both panes carry the same stream shape, so each lends the other
 *  its sample. Both numbers are in the step's name and verdict. */
function cadenceVerdicts(win: Win, kill: Kill, steps: Steps): string {
  const before = Math.max(...PANES.map((pane) => longestGap(win, pane, -Infinity, kill.at)));
  const bound = Math.max(before, STREAM_STEP_MS) + GAP_MARGIN;
  const parts: string[] = [];
  for (const pane of PANES) {
    const after = longestGap(win, pane, kill.at, kill.at + AROUND_AFTER);
    parts.push(`pane ${pane} ${after} ms`);
    steps.verdicts.push({
      name: `${kill.kind}: w${win.no} pane ${pane} longest gap between envelopes, ${after} ms after the kill against ${before} ms before it`,
      bound,
      ms: after,
      ok: after <= bound,
      why: `${after} ms between envelopes after the kill; the time before it held ${before} ms, so the bound is max(${before}, ${STREAM_STEP_MS}) + ${GAP_MARGIN} = ${bound} ms`,
      streams: "",
    });
  }
  return `${parts.join(", ")} after the kill against ${before} ms before it (bound ${bound} ms)`;
}

/** Kills one host and waits for what recovers. Window 2's editor is under load when a window host
 * dies. */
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
  // Sprint 712: the editors' watches run in the service host now, over each window host's own link
  // to it. A service host that came back with no link would leave every tree without refresh, so
  // each window's editor is used again: a file written on disk must show in its tree.
  if (!isWindowKill(done)) await Promise.all(wins.map((win) => editorLoad(win, `${kind} back`)));
  await load;
  if (isWindowKill(done)) await editorLoad(one, `${kind} back`);
  await sleep(Math.max(0, done.at + AROUND_AFTER + 300 - Date.now()));
  await Promise.all(wins.map(drain));
  if (isWindowKill(done))
    console.log(
      `window_host_isolation:   window 2 longest gap between envelopes: ${cadenceVerdicts(two, done, steps)}`,
    );
  for (const pane of PANES)
    console.log(
      `window_host_isolation:   window 1 pane ${pane}: ${JSON.stringify(recovery(one, pane, done.at))} (kill at ${done.at})`,
    );
  return done;
}
// ── the run
// ───────────────────────────────────────────────────────────────────────────────────────

const KILLS: KillKind[] = PLANT ? ["window-term"] : ["window-term", "window-kill", "service-kill"];

async function run(
  app: ElectronApplication,
  launch: Launch,
  steps: Steps,
): Promise<{ problems: string[]; seen: string[] }> {
  const first = await app.firstWindow({ timeout: 30_000 });
  await waitForApp(first);
  const origin = new URL(first.url()).origin;
  const api = daemonAt(origin);
  const parts = { net: new Network(), steps };
  const one = await bringUpWindow(app, first, 1, parts, api, origin);
  const two = await bringUpWindow(app, await openNewWindow(app, 30_000), 2, parts, api, origin);
  const wins: [Win, Win] = [one, two];
  await Promise.all(wins.map((win) => editorLoad(win, "before any kill")));
  console.log(
    `window_host_isolation: two windows of two streaming panes, each editor exercised; main's hosts: window 1 pid ${hostPid(launch, "window-term", one.id)}, window 2 pid ${hostPid(launch, "window-term", two.id)}, service pid ${hostPid(launch, "service-kill", 0)}`,
  );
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
  const found = traceFindings(launch, [one.id, two.id], kills);
  const missed = steps.verdicts
    .filter((entry) => !entry.ok)
    .map((entry) => `${entry.name} (bound ${entry.bound} ms): ${entry.why}`);
  return { problems: [...missed, ...found.problems], seen: found.seen };
}

function report(result: { problems: string[]; seen: string[] }, steps: Steps): number {
  const planted = PLANT
    ? ` (planted ${PLANT}${result.problems.length > 0 ? ", detected as intended" : ": NOT DETECTED"})`
    : "";
  console.log("window_host_isolation: step | bound ms | took ms | verdict");
  for (const entry of steps.verdicts)
    console.log(
      `  ${entry.name} | ${entry.bound} | ${entry.ms} | ${entry.ok ? "ok" : `MISSED: ${entry.why}`}`,
    );
  for (const line of result.seen) console.log(`  ${line}`);
  if (result.problems.length === 0) {
    console.log(
      `window_host_isolation: ${PLANT ? "FAIL" : "ok"}${planted} — ${KILLS.length} kill(s) held; window 2 never reconnected, window 1 resumed with no gap and no duplicate, the hosts' tags and ports named window 1 only`,
    );
    return PLANT ? 3 : 0;
  }
  console.error(`window_host_isolation: FAIL${planted} — ${result.problems.length} finding(s)`);
  for (const problem of result.problems) console.error(`  ${problem}`);
  return 1;
}

async function main(): Promise<void> {
  if (!PLANTS.includes(PLANT)) {
    console.error(
      `window_host_isolation: HOST_PLANT must be one of ${PLANTS.filter(Boolean).join(", ")}`,
    );
    process.exit(2);
  }
  if (TURNS !== "node" && TURNS !== "window") {
    console.error(
      `window_host_isolation: HOST_TURNS=${String(process.env.HOST_TURNS)}: "node" or "window"`,
    );
    process.exit(2);
  }
  const launch = launchArgs();
  const ui = PLANT ? plantedHost() : null;
  const options = {
    ...launch.options,
    args: ui ? [ui, ...launch.options.args.slice(1)] : launch.options.args,
  };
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
