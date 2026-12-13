// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The connection-budget gate (sprint 657; connection-architecture refactor, stage 1). The problem
// the refactor exists for: Chromium allows six connections per origin to one HTTP/1.x server, a
// session pane's record stream and an editor's watch streams each hold one for as long as they are
// open, so once six are held every other request the window makes (an editor read, a search, a
// save) queues behind them and never reaches the daemon.
// process/planning/2026-11-30-connection-architecture/repro/repro_budget.cjs measures that in a
// bare Chromium; this gate measures it in the Electron shell, from source, with the deterministic
// driver.
//
// What it drives: BUDGET_PANES (default 6) session panes, each on its own session whose turn runs a
// bash that prints a line every 0.2 s for 5 minutes (the shape harness/fixtures/golden_master
// builds); the editor in two of those panes, on two workspaces, and in each what a person does:
// list the tree, open a file, type and save it, open and scroll a 100,000-line file, read a lines
// page and a bytes page of large files, let the file watch fire, and search the workspace; then one
// more session, in a new pane, takes a turn. Each step has a bound and a name: tree, file and
// search reads 5 s; the save on disk 5 s; a watch change in the tree 2 s; the extra session's reply
// 10 s; the quit 3 s (the design review puts the baseline near 1 s).
//
// How it reads the requests: Playwright's request, response, finished and failed events for the
// window (the page's own), and, since sprint 695, the client boundary (library/request_tracker.ts
// `Network.watchClient`): the panes' `fetchJson` and streams and the window link's requests, which
// run in the window host and which Chromium never sees. A request with no answer is a request held.
// A failed run names the requests still without a response, with their age and sender, and the
// streams open. A step that fails with no request pending is a different failure: exit 2. The
// budget's failure is exit 1. A pass is exit 0.
//
// The drivers (the editor run, the streaming panes, the request bookkeeping) are in
// harness/library/, shared with four_windows_load.ts (sprint 664).
//
// Round 2 (sprint 657 r2; inventory 2026-12-05, gaps C17, D03-D05, D10-D18, P02) adds what the
// window's own code holds open, with no round-1 step changed:
//   BUDGET_TURNS=node (default) starts each streaming turn from this process, as round 1 did: the
//   turn's POST is outside the window's pool. BUDGET_TURNS=window starts it from the pane's input
//   bar, so RunController.sendTurn posts it and the request stays open until the turn parks (POST
//   /api/session/<id>/turn, server.py turn_sync): each running turn holds a connection beside its
//   stream. In that mode a second message is queued behind pane 1's running turn. In each editor,
//   after the search: replace on a file on disk and on an unsaved buffer, each undone; the tree's
//   find; quick open; a file with a grammar (a chunk from /assets/); a link followed from code and
//   from rendered Markdown; a binary file shown by its bytes. Before the streams open, on a session
//   that runs no turn: an edit sent with a message is on disk before the turn's first envelope (a
//   second editor over four panes' streams would itself need a seventh connection, so this step is
//   taken unloaded). The network watch covers /api/, /assets/ and the page itself.
//
// Today it exits 1 with six panes. With BUDGET_PANES=3 and BUDGET_TURNS=node it exits 0; with
// BUDGET_TURNS=window it exits 1, naming the held turn POSTs. It joins gates:electron at milestone
// 1, when the renderer holds no long-lived socket, in both modes. SHAKEOUT_APP=<Substrate.app> runs
// the bundle.

import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { PaneDrawnConnection, Signal } from "../../web/vocabulary/signals.gen";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { windowRecords, fileServiceRecords } from "../library/trace_reading";
import { runFolder } from "../library/run_folder";
import { clickMenuItem, setContentSize, QUIT_BOUND, quit } from "../library/main_process_driving";
import { daemonAt } from "../library/daemon_client";
import { watchDaemon } from "../library/daemon_relay";
import type { HangPlant } from "../library/daemon_relay_contract";
import {
  editorWorkspace,
  exercise,
  saveBeforeSend,
  type Ctx,
} from "../library/editor_load_exercise";
import { addFamilyFiles, exerciseFamilies } from "../library/editor_load_families";
import { paneState, sendFromPane, startAttach } from "../library/pane_driving";
import { Network, isTurnPost, pendingLine, reportTracker } from "../library/request_tracker";
import { READ_BOUND, Steps, pollUntil } from "../library/step_verdicts";
import {
  ATTACH_BOUND,
  createSession,
  extraSession,
  smallWorkspace,
  startStreams,
  type Session,
  type TurnStart,
} from "../library/streaming_sessions";

const PANES = Number(process.env.BUDGET_PANES ?? 6);
const TURNS = (process.env.BUDGET_TURNS ?? "node") as TurnStart;

const net = new Network();
let plant: HangPlant | null = null;
const steps = new Steps(undefined, () => net.pendingNow().map((entry) => pendingLine(entry)));
const verdicts = steps.verdicts;

const streamsOpen = () => net.streamsOpen();
const pendingNow = () => net.pendingNow();

function printVerdicts(): void {
  console.log("connection_budget: step | bound ms | took ms | verdict");
  for (const verdict of verdicts)
    console.log(
      `  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`,
    );
}

/** The tags the run left: the window's STREAM_ATTACHED and the file service's tags. The service
 *  host reports its tags and main writes them (sprints 712 to 717), so they are in `main.jsonl`;
 *  the daemon writes the same tags for a request it answers itself, in `server.jsonl`: both files
 *  are read. */
function printTrace(launch: Launch): void {
  const attached = windowRecords(launch).filter(
    (record) => record.name === String(Signal.STREAM_ATTACHED),
  ).length;
  const names = fileServiceRecords(launch, [
    Signal.FILES_LISTED,
    Signal.FILE_READ,
    Signal.FILES_SEARCHED,
    Signal.FILE_WRITTEN,
    Signal.FILE_LINES_READ,
    Signal.FILE_BYTES_READ,
    Signal.FILES_WATCH_OPENED,
    Signal.FILES_WATCH_CLOSED,
  ]).map((record) => record.name);
  const count = (tag: Signal) => names.filter((name) => name === String(tag)).length;
  console.log(
    `connection_budget: trace — STREAM_ATTACHED ${attached}; FILES_LISTED ${count(Signal.FILES_LISTED)}, FILE_READ ${count(Signal.FILE_READ)}, FILES_SEARCHED ${count(Signal.FILES_SEARCHED)}, FILE_WRITTEN ${count(Signal.FILE_WRITTEN)}, FILE_LINES_READ ${count(Signal.FILE_LINES_READ)}, FILE_BYTES_READ ${count(Signal.FILE_BYTES_READ)}, FILES_WATCH_OPENED ${count(Signal.FILES_WATCH_OPENED)}`,
  );
}

/** The held turn POSTs, one line each with its age: requests the daemon answers when the turn
 * parks. */
function heldLines(): string[] {
  return net.heldTurns().map((entry) => pendingLine(entry));
}

/** What a step's miss found waiting, apart from the held turn POSTs, which the step recorded with a
 * `HELD ` prefix. */
const waited = (entry: { pending?: string[] }) =>
  (entry.pending ?? []).filter((line) => !line.startsWith("HELD "));

/** The first miss names every request waiting then (the held turn POSTs among them); later misses
 * are the same queue, longer. */
function printWaiting(missed: { name: string; pending?: string[] }[]): void {
  const first = missed.find((entry) => waited(entry).length > 0);
  for (const line of first?.pending ?? [])
    console.error(`  waiting when "${first?.name}" missed: ${line}`);
  for (const entry of missed.filter((later) => later !== first && waited(later).length > 0))
    console.error(`  waiting when "${entry.name}" missed: ${waited(entry).length} request(s)`);
}

/** The exit code and what is printed for it. The pending list is read before the quit changes it;
 *  the held turn POSTs are listed beside it and are not what makes a miss a budget miss: a miss is
 *  the budget's when some other request waited. */
function verdict(pending: string[], open: string[], held: string[]): number {
  const missed = verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(
      `connection_budget: ok — ${PANES} session panes streaming, turns started from the ${TURNS} (peak ${net.peakTotal} streams open, ${held.length} turn POSTs held), two editors read, searched, replaced, saved and watched, the extra session replied, quit in ${verdicts[verdicts.length - 1].ms} ms`,
    );
    return 0;
  }
  const budget =
    (pending.length > 0 || missed.some((entry) => waited(entry).length > 0)) &&
    missed.some((entry) => entry.name !== "quit");
  console.error(
    `connection_budget: FAIL (${budget ? "budget" : "not the budget"}) — ${missed.length} step(s) missed; turns started from the ${TURNS}; ${open.length} streams open at the end (peak ${net.peakTotal}); ${held.length} turn POST(s) held; ${pending.length} other request(s) pending`,
  );
  for (const line of held) console.error(`  held: ${line}`);
  for (const line of pending) console.error(`  pending: ${line}`);
  printWaiting(missed);
  for (const entry of missed)
    console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}`);
  return budget ? 1 : 2;
}

/** Save before send, on a session that runs no turn, before the streams open: the check is the
 *  order of two requests, the edit's PUT then the turn's POST, and a message to a streaming session
 *  would start its five-minute turn. The PUT is the request round 1's "type and save" loads under
 *  six streams. */
async function quietSaveBeforeSend(ctx: Ctx, api: Session): Promise<void> {
  const win = ctx.win;
  const quiet = await createSession(api, "budget-send", smallWorkspace("send"), false);
  await startAttach(win, 1, quiet);
  await pollUntil(
    "pane 1 on the quiet session",
    ATTACH_BOUND,
    () => paneState(win, 1),
    (state) =>
      state?.sessionId === quiet && state.connection === String(PaneDrawnConnection.CONNECTED),
  );
  const state = await paneState(win, 1);
  await saveBeforeSend(ctx, {
    root: state?.workspacePath ?? "",
    session: quiet,
    pane: 1,
    label: "send",
  });
}

/** A second message while pane 1's turn runs: the daemon serializes on the session's lock, so its
 * POST holds a connection too. */
async function queueSecondMessage(win: Page): Promise<void> {
  const before = net.tracked.filter(isTurnPost).length;
  await steps.step("a second message queues behind pane 1's running turn", READ_BOUND, async () => {
    await sendFromPane(win, 1, "and then this");
    await pollUntil(
      "the queued turn's POST sent",
      READ_BOUND,
      () => Promise.resolve(net.tracked.filter(isTurnPost).length),
      (sent) => sent > before,
    );
  });
}

/** The editor in panes 1 and 2, each on its own workspace. */
async function driveEditors(ctx: Ctx, roots: string[], sessions: string[]): Promise<void> {
  for (let index = 0; index < 2; index++) {
    const state = await paneState(ctx.win, index + 1);
    await exercise(ctx, {
      root: state?.workspacePath ?? roots[index],
      session: sessions[index],
      pane: index + 1,
      label: `editor ${index + 1}`,
    });
  }
}

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  const win = await app.firstWindow({ timeout: 30_000 });
  // Before the page's own scripts run where they can: its first requests (the boot loaders) are the
  // controller's, in the window host.
  await net.watchClient(win, 1);
  await waitForApp(win);
  // A click or fill on an element a queued request never drew fails in a step's bound, not in
  // Playwright's 30 s.
  win.setDefaultTimeout(10_000);
  await setContentSize(app);
  const origin = new URL(win.url()).origin;
  net.watch(win, origin, 1);
  // ⌘S is the File ▸ Save menu item (menu-save): a native accelerator, which the page's key events
  // do not reach.
  const ctx: Ctx = { win, net, steps, save: () => clickMenuItem(app, "menu-save") };
  ctx.after = (ws) => exerciseFamilies(ctx, ws);
  const api = daemonAt(origin);
  const editorRoots = [editorWorkspace("alpha"), editorWorkspace("beta")];
  for (const root of editorRoots) addFamilyFiles(root);
  const roots = [
    ...editorRoots,
    ...Array.from({ length: PANES - 2 }, (_, index) => smallWorkspace(`p${index + 3}`)),
  ];
  const sessions = await Promise.all(
    roots.map((root, index) => createSession(api, `budget-${index + 1}`, root, true)),
  );
  const extra = await createSession(api, "budget-extra", smallWorkspace("extra"), false);

  await quietSaveBeforeSend(ctx, api);
  await startStreams(win, api, steps, sessions, "", TURNS);
  if (TURNS === "window") await queueSecondMessage(win);
  console.log(
    `connection_budget: ${PANES} session panes, turns from the ${TURNS}; ${streamsOpen().length} streams open in the window before the editors (peak ${net.peakTotal}), ${net.heldTurns().length} turn POSTs held`,
  );
  await win.screenshot({ path: join(shots, "panes.png") });
  await driveEditors(ctx, roots, sessions);
  await extraSession(win, steps, extra, PANES + 1, "");
  await win.screenshot({ path: join(shots, "end.png") });

  // Before the pending list is read: it waits for a request in flight to answer, and a held one
  // then fails the gate (sprint 707).
  await reportTracker("connection_budget", net, steps, [1], plant);
  const pending = pendingNow()
    .filter((entry) => !isTurnPost(entry))
    .map((entry) => pendingLine(entry));
  const held = heldLines();
  const open = streamsOpen().map((entry) => entry.path);
  printVerdicts();
  console.log(
    `connection_budget: streams open at the end ${open.length}, peak ${net.peakTotal}; turn POSTs held ${held.length}`,
  );
  for (const path of open) console.log(`  stream open: ${path}`);
  for (const line of held) console.log(`  held: ${line}`);
  for (const entry of net.tracked.filter(isTurnPost))
    console.log(
      `  turn POST ${entry.path}: sent +${entry.t0 - net.tracked[0].t0} ms, response ${entry.tResponse === null ? "none" : `+${entry.tResponse - entry.t0} ms`}, ended ${entry.tEnd === null ? "no" : `+${entry.tEnd - entry.t0} ms`}`,
    );
  await quit(app, launch, steps, QUIT_BOUND, "connection_budget");
  printTrace(launch);
  return verdict(pending, open, held);
}

async function main(): Promise<void> {
  if (TURNS !== "node" && TURNS !== "window")
    throw new Error(`BUDGET_TURNS=${String(process.env.BUDGET_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 2)
    throw new Error(
      `BUDGET_PANES=${String(process.env.BUDGET_PANES)}: two session panes at least, one for each editor`,
    );
  const shots = runFolder("sprint-657", `${PANES}-panes-${TURNS}`);
  const launch = launchArgs();
  plant = watchDaemon(launch);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`connection_budget: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
  } finally {
    await app.close().catch(() => undefined);
    plant?.stop();
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
