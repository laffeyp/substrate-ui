// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The short requests the bars and pages make, with the pool full (sprint 672; connection-architecture refactor, stage 1;
// inventory rows C02, C04, C05, C07, C08, C10, C19, C21, C22, C23, C24, C26, C27, C28, C29, D19). Each is one request a
// person causes from a bar, a page, a key or a link, and no gate sends any of them while connections are busy:
// controls_mid_session, the escape_* family, assay_page, studio_page, records_* and electron_deeplink run on an idle app.
//
// What it drives, in one Electron window from source, against the real daemon (the deterministic driver; the roster is the
// offline one): pane 1 and pane 2 stay unbound with their loaders settled (a new pane loads its roster when it is made, so a
// pane made once the pool is full could not list a model at all); PANES (default 6) session panes, in panes 3 and up, stream
// turns as card 657 builds them (lib/window_load.ts STREAM_COMMAND), so the six connections are held. Then, one trigger each,
// from the surface that sends it:
//   C07  pane 1's picker: a typed folder, the deterministic row, guidance, length, tone (the tone pick binds the pane and
//        records the folder: POST /api/workspaces).
//   C10  the first message in pane 1: POST /api/session.
//   C24  /length, /tone, /guidance, /handoff typed in pane 3's bar: PATCH /api/session/<id>.
//   C26, C27  /think auto: GET then PATCH /api/session/<id>. Every model offers auto; the deterministic driver advertises no level.
//   C28  /name: PATCH /api/session/<id>.
//   C02  /list, and the Records page opening: GET /api/session (the Records page also reads C06).
//   D19  a substrate://session/ link into pane 2, sent as the OS sends it (app.emit("open-url")): GET /api/session/<id>.
//   C08  the Records page's workspace row expanded: GET /api/sessions/by-workspace.
//   C04, C05  the Assay page: the page draws a constant and sends nothing (web/app/AssayPage.tsx); nothing in web/ calls
//        loadAssays or loadAssayReport, so the gate opens the page and checks that no /api/assay request leaves it, then calls
//        the two controller methods through window.__vm, the only caller there is.
//   C21, C22, C23  the Studio page's validate and build buttons: POST /api/validate, then POST /api/validate and POST /api/build.
//        The page is inert (its body takes no pointer: web/app/StudioPage.tsx), so the gate dispatches each button's own click in
//        the page, as the card says a gutter's interception is handled elsewhere (cards 670, 671).
//   C29  Escape in pane 3 while its turn runs: POST .../interrupt.
//   C19  /exit in pane 3: POST .../end.
// The last two free connections (a cancelled turn's held POST, an ended session's stream), so they run after every other row, with
// the pool still full for all of them.
//
// What it measures, each request named: the trigger, the pool's occupancy when it was sent (streams open, turn POSTs held, other
// requests pending, and Chromium's connections to the daemon by lsof), the time from the action to the request's answer, and the time
// from the action to the window showing the result (a transcript row, a bound pane, a drawn row, the Studio's output line).
// Bounds: 5 s each, 10 s for the Studio build (the route launches the topology). A request that never answers is named, with its age.
//
// Both turn modes, as in cards 657, 664, 669, 670 and 671: CONTROLS_TURNS=node (default) starts each streaming turn from this
// process, a request outside the window's pool; CONTROLS_TURNS=window sends it from the pane's input bar, so each running turn's POST
// holds a connection beside its stream. Exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.
// T4 (electron/main/invariants) breaks for a pane that is behind and draws nothing for 1 s; every T4 is counted and reported, and any
// other INVARIANT_BROKEN fails the run (exit 2 when nothing else did), as cards 670 and 671 do.
//
// PANES runs 1 to 6 (the window holds eight panes: PANES + the two unbound ones). When the gate passes it says so and runs itself at the
// larger PANES to name the smallest at which it fails; CONTROLS_SWEEP=1 runs it at 1 to 6 and names the smallest that fails.
// Drivers are lib/window_load.ts, shared with connection_budget.ts, four_windows_load.ts, write_rate.ts, fanout_and_polls.ts and
// signin_load.ts. SHAKEOUT_APP=<Substrate.app> runs the bundle. It joins gates:electron at milestone 1.
//
// Sprint 688: `SubstrateClient.fetchJson` goes over the pane's port to its window host, so the C rows' requests no longer appear in the
// page's network. Sprint 695: the gate reads them with the tracker the other load gates share (lib/window_load.ts `Network.watchClient`:
// the pane clients' methods and the window link's port), beside the page's network; the D19 row's request, which `daemonFetch` sends
// over the window link, is read there too. A row's answer is the call's promise settling, which is when the controller has the answer.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { PaneDrawnConnection } from "../../web/vocabulary/signals.gen";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { runFolder } from "../library/run_folder";
import { setContentSize } from "../library/main_process_driving";
import { judgeBreaks, printFailure, type BreakJudgement } from "../library/step_verdicts";
import { smallestFailing, type SweepGate } from "../library/pane_count_sweep";
import {
  ATTACH_BOUND, READ_BOUND, createSession, isTurnPost, paneState, pendingLine, plantHang,
  reportTracker, sendFromPane, sessionApi, smallWorkspace, splitLargest, startAttach, until,
  type HangPlant, type Session,
} from "./lib/window_load";
import { armFolder, controls, endSession, firstMessage, interrupt } from "./controls_load_bars";
import { assayPage, deepLink, recordsPage, studioPage } from "./controls_load_pages";
import {
  BOUND, BUILD_BOUND, LINK_PANE, PANES, TURNS, allTracked, net, notExercised, occupancyLog,
  pendingAll, pool, poolLine, printReport, printTrace, steps, waitingLines, type Rig,
} from "./request_rows";

const MAX_PANES = 8;
const FIRST_STREAM_PANE = 3;

let plant: HangPlant | null = null;

// ── the set-up ────────────────────────────────────────────────────────────────────────────────────

/** The session panes, in panes FIRST_STREAM_PANE and up, one stream each, then every session's turn running. lib/window_load.ts
 *  startStreams numbers its panes from 1, and here panes 1 and 2 are the unbound ones, made before the pool fills. */
async function streamPanes(win: Page, api: Session, sessions: string[]): Promise<void> {
  for (let index = 0; index < sessions.length; index++) {
    const pane = FIRST_STREAM_PANE + index;
    await splitLargest(win, pane);
    await startAttach(win, pane, sessions[index]);
    await steps.step(`pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} connected`, ATTACH_BOUND, () => paneState(win, pane), (state) => state?.sessionId === sessions[index] && state.connection === String(PaneDrawnConnection.CONNECTED));
    });
  }
  const panes = sessions.map((_, index) => FIRST_STREAM_PANE + index);
  const before = await Promise.all(panes.map((pane) => paneState(win, pane)));
  if (TURNS === "node") {
    // POST /turn answers when the turn parks, which is after the five minutes the script runs: not awaited.
    for (const id of sessions) void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  } else {
    for (const pane of panes) await steps.step(`pane ${pane} sends its message`, READ_BOUND, () => sendFromPane(win, pane, "run the script"));
  }
  for (const [index, pane] of panes.entries()) {
    await steps.step(`pane ${pane} receives its streaming turn`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} envelopes grow`, ATTACH_BOUND, () => paneState(win, pane), (state) => (state?.envelopes ?? 0) >= (before[index]?.envelopes ?? 0) + 5);
    });
  }
}

/** How many times the window's GET of `route` has been answered since the network was watched. */
const loadersSettled = (route: string) => Promise.resolve(allTracked().filter((entry) => entry.method === "GET" && entry.path.split("?")[0] === route && entry.tResponse !== null).length);

async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  // Before the page's own scripts run where they can: its first requests (the boot loaders) are the controller's, in the window host.
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await setContentSize(app);
  const origin = new URL(win.url()).origin;
  pool.port = new URL(origin).port;
  net.watch(win, origin, 1);
  const api = sessionApi(origin);
  // Pane 1's loaders ran at boot, before the page's network was watched; its roster's arrival is the window's own signal. Pane 2's run
  // after `net.watch`, so each of its three requests is seen to answer.
  await win.waitForFunction(() => ((window as unknown as { __vmSignals?: { name: string }[] }).__vmSignals ?? []).some((signal) => signal.name === "DRIVER_ROSTER_LOADED"), undefined, { timeout: 30_000 });
  await splitLargest(win, LINK_PANE);
  for (const route of ["/api/models", "/api/bundles", "/api/workspaces"]) {
    await until(`pane ${LINK_PANE}'s ${route} answered`, ATTACH_BOUND, () => loadersSettled(route), (answered) => answered >= 1);
  }
  // The Records page and the recents leave out $TMPDIR paths (daemon/sessions/workspaces.py _is_temp_workspace), so the folder the picker arms and the link's
  // target runs in is under the repo's git-ignored gate scratch folder, as records_workspace_box.ts does; it is removed when the run ends.
  const workspace = join(__dirname, ".scratch", `controls-ws-${process.pid}`);
  mkdirSync(workspace, { recursive: true });
  writeFileSync(join(workspace, "note.txt"), "the workspace the picker arms\n");
  const sessions = await Promise.all(Array.from({ length: PANES }, (_, index) => createSession(api, `controls-${index + 1}`, smallWorkspace(`controls${index + 1}`), true)));
  // The link's target: an idle session in the workspace pane 1 will arm, so the Records page lists it.
  const target = await createSession(api, "controls-link-target", workspace, false);
  await streamPanes(win, api, sessions);
  return { app, win, api, sessions, target, workspace };
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

async function run(app: ElectronApplication, shots: string): Promise<string[]> {
  const rig = await setUp(app);
  const { win } = rig;
  occupancyLog.push(`the streams open: ${poolLine()}`);
  console.log(`controls_load: pool — ${occupancyLog[0]}`);
  await win.screenshot({ path: join(shots, "panes.png") }).catch(() => undefined);
  await armFolder(rig);
  await firstMessage(rig);
  await controls(rig);
  await deepLink(rig);
  await recordsPage(rig);
  await assayPage(rig);
  await studioPage(rig);
  await interrupt(rig);
  await endSession(rig);
  await reportTracker("controls_load", net, steps, [1], plant); // before the quit, while the requests can still answer (sprint 707)
  await win.screenshot({ path: join(shots, "end.png") }).catch(() => undefined);
  return pendingAll().filter((entry) => !isTurnPost(entry) && entry.type !== "eventsource").map((entry) => pendingLine(entry));
}

function poolSum(): string {
  const held = TURNS === "window" ? `, and the window's turns hold ${PANES} POSTs` : "";
  return `${PANES} streaming pane(s) hold ${PANES} streams${held}, against the pool of six (Chromium held at most ${pool.peakOccupied})`;
}

/** The exit code: 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending. */
function finish(pending: string[]): number {
  const missed = steps.verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(`controls_load: ok — passes with ${PANES} streaming pane(s), turns from the ${TURNS}: every request of the 16 rows answered and showed within its bound (${BOUND} ms; ${BUILD_BOUND} ms for the build)${notExercised.size ? `, except ${[...notExercised.keys()].join(", ")}, not exercised (see above)` : ""}; ${poolSum()}.`);
    return 0;
  }
  const waiting = pending.length > 0 || missed.some((entry) => (entry.pending ?? []).length > 0);
  const kind = waiting ? "requests pending" : "nothing pending";
  printFailure("controls_load", kind, `${PANES} streaming pane(s), turns from the ${TURNS}; ${poolSum()}`, pending, missed);
  return waiting ? 1 : 2;
}

const BREAKS: BreakJudgement = {
  gate: "controls_load",
  isExpected: (entry) => entry.rule === "T4",
  describe: (expected) =>
    `${expected.length} T4${expected.length ? ` (panes ${expected.map((entry) => String(entry.pane)).join(", ")})` : ""}`,
  failure: 2,
};

// ── running itself at other pane counts ───────────────────────────────────────────────────────────

const SWEEP: SweepGate = {
  name: "controls_load",
  script: __filename,
  childVariable: "CONTROLS_CHILD",
  sweepVariable: "CONTROLS_SWEEP",
  timeoutMinutes: 20,
};

/** Drives the app to its end and closes it; the requests still pending, and the exit code of the verdicts. */
async function drive(launch: Launch, shots: string): Promise<number> {
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let pending: string[] = [];
  try {
    pending = await run(app, shots);
  } catch (err) {
    console.error(`controls_load: FAIL (no verdict) — ${(err as Error).message}`);
    steps.verdicts.push({ name: "the run reached its end", bound: 0, ms: 0, ok: false, why: (err as Error).message.split("\n")[0], streams: "", pending: waitingLines() });
    pending = waitingLines();
  } finally {
    await app.close().catch(() => undefined);
  }
  try {
    printTrace(launch);
    printReport();
    return finish(pending);
  } catch (err) {
    console.error(`controls_load: FAIL (no verdict) — ${(err as Error).message}`);
    printReport();
    return 2;
  }
}

function checkEnvironment(): void {
  if (TURNS !== "node" && TURNS !== "window") throw new Error(`CONTROLS_TURNS=${String(process.env.CONTROLS_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1 || PANES > MAX_PANES - 2) throw new Error(`PANES=${String(process.env.PANES)}: 1 to ${MAX_PANES - 2} (the window holds ${MAX_PANES} panes, and two are the unbound ones)`);
}

async function main(): Promise<void> {
  checkEnvironment();
  if (process.env.CONTROLS_SWEEP === "1") {
    const failing = smallestFailing(SWEEP, 1, MAX_PANES - 2);
    console.log(`controls_load: sweep — ${failing === null ? `the gate passes at every PANES from 1 to ${MAX_PANES - 2}` : `the smallest PANES at which the gate does not pass is ${failing}`} (turns from the ${TURNS})`);
    process.exit(failing === null ? 0 : 1);
  }
  const shots = runFolder("sprint-672", `${PANES}-panes-${TURNS}`);
  // plantsBreaks: cleanup must not exit on a T4; judgeBreaks reads every break.
  const launch = launchArgs({ plantsBreaks: true });
  plant = plantHang(launch);
  const code = judgeBreaks(launch.state, await drive(launch, shots), BREAKS);
  plant?.stop();
  rmSync(join(__dirname, ".scratch", `controls-ws-${process.pid}`), { recursive: true, force: true });
  launch.cleanup({ keep: code !== 0 });
  if (code === 0 && !process.env.CONTROLS_CHILD) {
    const failing = smallestFailing(SWEEP, PANES + 1, MAX_PANES - 2);
    console.log(`controls_load: passes today at PANES=${PANES}; ${failing === null ? `it also passes at every larger PANES up to ${MAX_PANES - 2}, the most the window holds, so no PANES fails` : `the smallest PANES at which it fails is ${failing}`}`);
  }
  process.exit(code);
}

void main();