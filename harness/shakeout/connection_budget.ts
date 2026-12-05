// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The connection-budget gate (sprint 657; connection-architecture refactor, stage 1). The problem the
// refactor exists for: Chromium allows six connections per origin to one HTTP/1.x server, a session pane's
// record stream and an editor's watch streams each hold one for as long as they are open, so once six are
// held every other request the window makes (an editor read, a search, a save) queues behind them and never
// reaches the daemon. process/planning/2026-11-30-connection-architecture/repro/repro_budget.cjs measures that
// in a bare Chromium; this gate measures it in the Electron shell, from source, with the deterministic driver.
//
// What it drives: BUDGET_PANES (default 6) session panes, each on its own session whose turn runs a bash
// that prints a line every 0.2 s for 5 minutes (the shape harness/fixtures/golden_master builds); the editor
// in two of those panes, on two workspaces, and in each what a person does: list the tree, open a file, type
// and save it, open and scroll a 100,000-line file, read a lines page and a bytes page of large files, let the
// file watch fire, and search the workspace; then one more session, in a new pane, takes a turn. Each step has
// a bound and a name: tree, file and search reads 5 s; the save on disk 5 s; a watch change in the tree 2 s;
// the extra session's reply 10 s; the quit 3 s (the design review puts the baseline near 1 s).
//
// How it reads the network: Playwright's request, response, finished and failed events for the window. They
// fire in the renderer, before Chromium's per-origin queue, so a request held in the queue is a request with
// no response. A failed run names the requests still without a response, with their age, and the streams open.
// A step that fails with no request pending is a different failure: exit 2. The budget's failure is exit 1.
// A pass is exit 0.
//
// The drivers (the editor run, the streaming panes, the request bookkeeping) are in lib/window_load.ts, shared with
// four_windows_load.ts (sprint 664).
//
// Today it exits 1 with six panes. With BUDGET_PANES=3 it exits 0. It joins gates:electron at milestone 1,
// when the renderer holds no long-lived socket. SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication } from "playwright";
import { Signal } from "../../web/vm/signals.gen";
import { launchArgs, waitForApp, windowRecords, type Launch } from "./lib/electron";
import {
  QUIT_BOUND, Network, Steps, createSession, editorWorkspace, exercise, extraSession, paneState, quit,
  sessionApi, smallWorkspace, startStreams,
} from "./lib/window_load";

const PANES = Number(process.env.BUDGET_PANES ?? 6);

const net = new Network();
const steps = new Steps();
const verdicts = steps.verdicts;

const streamsOpen = () => net.streamsOpen();
const pendingNow = () => net.pendingNow();

function printVerdicts(): void {
  console.log("connection_budget: step | bound ms | took ms | verdict");
  for (const verdict of verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
}

/** The tags the run left: the window's STREAM_ATTACHED and the server's editor-read tags. */
function printTrace(launch: Launch): void {
  const attached = windowRecords(launch).filter((record) => record.name === String(Signal.STREAM_ATTACHED)).length;
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  const names = readFileSync(join(traces, boot, "server.jsonl"), "utf8").split("\n").filter(Boolean).map((line) => (JSON.parse(line) as { name: string }).name);
  const count = (tag: Signal) => names.filter((name) => name === String(tag)).length;
  console.log(`connection_budget: trace — STREAM_ATTACHED ${attached}; FILES_LISTED ${count(Signal.FILES_LISTED)}, FILE_READ ${count(Signal.FILE_READ)}, FILES_SEARCHED ${count(Signal.FILES_SEARCHED)}, FILE_WRITTEN ${count(Signal.FILE_WRITTEN)}, FILE_LINES_READ ${count(Signal.FILE_LINES_READ)}, FILE_BYTES_READ ${count(Signal.FILE_BYTES_READ)}, FILES_WATCH_OPENED ${count(Signal.FILES_WATCH_OPENED)}`);
}

/** The exit code and what is printed for it. The pending list is read before the quit changes it. */
function verdict(pending: string[], open: string[]): number {
  const missed = verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(`connection_budget: ok — ${PANES} session panes streaming (peak ${net.peakTotal} streams open), two editors read, searched, saved and watched, the extra session replied, quit in ${verdicts[verdicts.length - 1].ms} ms`);
    return 0;
  }
  const budget = pending.length > 0 && missed.some((entry) => entry.name !== "quit");
  console.error(`connection_budget: FAIL (${budget ? "budget" : "not the budget"}) — ${missed.length} step(s) missed; ${open.length} streams open at the end (peak ${net.peakTotal}); ${pending.length} request(s) pending`);
  for (const line of pending) console.error(`  pending: ${line}`);
  for (const entry of missed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}`);
  return budget ? 1 : 2;
}

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  const win = await app.firstWindow({ timeout: 30_000 });
  await waitForApp(win);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
  const origin = new URL(win.url()).origin;
  net.watch(win, origin, 1);
  // ⌘S is the File ▸ Save menu item (menu-save): a native accelerator, which the page's key events do not reach.
  const ctx = { win, net, steps, save: () => app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-save")?.click(); }) };
  const api = sessionApi(origin);
  const roots = [editorWorkspace("alpha"), editorWorkspace("beta"), ...Array.from({ length: PANES - 2 }, (_, index) => smallWorkspace(`p${index + 3}`))];
  const sessions = await Promise.all(roots.map((root, index) => createSession(api, `budget-${index + 1}`, root, true)));
  const extra = await createSession(api, "budget-extra", smallWorkspace("extra"), false);

  await startStreams(win, api, steps, sessions, "");
  console.log(`connection_budget: ${PANES} session panes; ${streamsOpen().length} streams open in the window before the editors (peak ${net.peakTotal})`);
  await win.screenshot({ path: join(shots, "panes.png") });
  for (let index = 0; index < 2; index++) {
    const state = await paneState(win, index + 1);
    await exercise(ctx, { root: state?.workspacePath ?? roots[index], session: sessions[index], pane: index + 1, label: `editor ${index + 1}` });
  }
  await extraSession(win, steps, extra, PANES + 1, "");
  await win.screenshot({ path: join(shots, "end.png") });

  const pending = pendingNow().map((entry) => `${entry.method} ${entry.path} (${entry.type}), pending ${Date.now() - entry.t0} ms`);
  const open = streamsOpen().map((entry) => entry.path);
  printVerdicts();
  console.log(`connection_budget: streams open at the end ${open.length}, peak ${net.peakTotal}`);
  for (const path of open) console.log(`  stream open: ${path}`);
  await quit(app, launch, steps, QUIT_BOUND, "connection_budget");
  printTrace(launch);
  return verdict(pending, open);
}

async function main(): Promise<void> {
  if (!Number.isInteger(PANES) || PANES < 2) throw new Error(`BUDGET_PANES=${String(process.env.BUDGET_PANES)}: two session panes at least, one for each editor`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-657-${stamp}-${PANES}-panes`);
  mkdirSync(shots, { recursive: true });
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`connection_budget: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
