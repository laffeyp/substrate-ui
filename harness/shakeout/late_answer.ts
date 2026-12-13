// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A late answer lands in the pane that asked (sprint 688; connection-architecture refactor, stage
// 4; BLACKBOARD 2026-12-05, the open question from card 672: "a request answered late binds the
// pane that has focus when it lands, not the pane that sent it").
//
// One Electron window from source, against the real daemon: pane 1 and pane 2 each hold a session,
// pane 1 has the focus. The daemon this launch started (found by its state root,
// library/process_lookup.ts) is stopped with SIGSTOP, so a request made now is not answered until
// it is continued. While it is stopped:
//   pane 2's controller sends `/length terse` and pane 1's sends `/tone blunt` (the bar's own
//   route, `submitLine`, so the focus stays where it is: typing goes to the focused pane). Each is
//   a PATCH through `fetchJson`; each draws a ControlSet row in its own pane's transcript when
//   answered.
// After 1.5 s with neither row drawn, the daemon is continued (SIGCONT, in a finally as well). Both
// answers land late. The probe reads each pane's transcript: pane 2 must hold "length set to terse"
// and not "tone set to blunt"; pane 1 the reverse. The focus is read before the continue and after
// the last answer, and must be pane 1 both times.
//
// Exit 0 the answers landed in their own panes with the focus unmoved; 1 an answer landed in the
// wrong pane, or did not land; 2 the run failed. A request still without an answer at the end, or
// ended by its deadline, fails it too (sprint 707: the tracker of library/request_tracker.ts,
// `LOAD_PLANT_HANG=1` holds one route); the daemon's 1.5 s stop is shorter than any deadline, so
// none of its held requests counts. Run it with `npm run gate:late-answer`; it is in
// gates:electron.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { PaneDrawnConnection } from "../../web/vocabulary/signals.gen";
import { backendPids } from "../library/process_lookup";
import { forEachJsonlLine } from "../library/trace_reading";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { daemonAt } from "../library/daemon_client";
import { watchDaemon } from "../library/daemon_relay";
import type { HangPlant } from "../library/daemon_relay_contract";
import { clickPane, paneState, splitPane, startAttach } from "../library/pane_driving";
import { Network, heldRequests } from "../library/request_tracker";
import { pollUntil, sleep } from "../library/step_verdicts";
import { ATTACH_BOUND, createSession, smallWorkspace } from "../library/streaming_sessions";

const FROZEN_MS = 1_500;
const LAND_BOUND = 5_000;

const focused = (win: Page) => win.evaluate<number | null>("window.__vm.activePaneId");

const controlRows = (win: Page, pane: number) =>
  win.evaluate<string[]>(`(function () {
  var c = window.__vm.get(${pane});
  return c ? c.snapshot().transcript.filter(function (r) { return r.kind === "ControlSet"; }).map(function (r) { return String(r.text); }) : [];
})()`);

const submit = (win: Page, pane: number, line: string) =>
  win.evaluate(
    `(function () { void window.__vm.get(${pane}).submitLine(${JSON.stringify(line)}); return null; })()`,
  );

/** A stopped or continued daemon: only the processes this launch started, by their state root. */
function signalDaemon(state: string, signal: "SIGSTOP" | "SIGCONT"): number {
  const pids = backendPids(state);
  for (const pid of pids) process.kill(pid, signal);
  return pids.length;
}

async function attachPanes(win: Page, sessions: [string, string]): Promise<void> {
  await startAttach(win, 1, sessions[0]);
  await splitPane(win, 2);
  await startAttach(win, 2, sessions[1]);
  for (const [index, session] of sessions.entries()) {
    const pane = index + 1;
    await pollUntil(
      `pane ${pane} connected`,
      ATTACH_BOUND,
      () => paneState(win, pane),
      (state) =>
        state?.sessionId === session && state.connection === String(PaneDrawnConnection.CONNECTED),
    );
  }
}

/** The focus follows a click, and the probe can read it: pane 2 takes it and pane 1 takes it back.
 */
async function checkFocusReadable(win: Page): Promise<void> {
  await clickPane(win, 2);
  const two = await focused(win);
  await clickPane(win, 1);
  const one = await focused(win);
  if (two !== 2 || one !== 1)
    throw new Error(
      `the probe cannot read the focus: after a click in pane 2 it is ${String(two)}, after one in pane 1 ${String(one)}`,
    );
}

interface Landed {
  pane: number;
  rows: string[];
  atMs: number | null;
}

async function landing(win: Page, since: number, pane: number, row: string): Promise<Landed> {
  const t0 = Date.now();
  let rows: string[] = [];
  while (Date.now() - t0 < LAND_BOUND) {
    rows = await controlRows(win, pane);
    if (rows.some((text) => text.startsWith(row))) return { pane, rows, atMs: Date.now() - since };
    await sleep(25);
  }
  return { pane, rows, atMs: null };
}

/** What the run saw: both panes' ControlSet rows while the daemon was stopped and after the last
 * answer, when each answer landed, and the focus. */
interface Observed {
  stoppedMs: number;
  early: [string[], string[]];
  later: [string[], string[]];
  two: Landed;
  one: Landed;
  focusBefore: number | null;
  focusAfter: number | null;
}

/** Stops the daemon, sends one control from each pane without moving the focus, continues the
 * daemon, and reads where each answer landed. */
async function lateAnswers(win: Page, state: string): Promise<Observed> {
  const stopped = signalDaemon(state, "SIGSTOP");
  if (stopped !== 1) throw new Error(`expected this launch's one daemon, found ${stopped}`);
  const sentAt = Date.now();
  await submit(win, 2, "/length terse");
  await submit(win, 1, "/tone blunt");
  await sleep(FROZEN_MS);
  const early: Observed["early"] = [await controlRows(win, 1), await controlRows(win, 2)];
  const focusBefore = await focused(win);
  signalDaemon(state, "SIGCONT");
  const continuedAt = Date.now();
  const [two, one] = await Promise.all([
    landing(win, continuedAt, 2, "length set to terse"),
    landing(win, continuedAt, 1, "tone set to blunt"),
  ]);
  const focusAfter = await focused(win);
  return {
    stoppedMs: continuedAt - sentAt,
    early,
    later: [await controlRows(win, 1), await controlRows(win, 2)],
    two,
    one,
    focusBefore,
    focusAfter,
  };
}

const drew = (rows: string[], prefix: string): boolean =>
  rows.some((text) => text.startsWith(prefix));
const when = (landed: Landed): string =>
  landed.atMs === null ? "never" : `${landed.atMs} ms later`;

/** Prints what the run saw and judges it: each row in its own pane, none early, the focus in pane 1
 * throughout. */
function verdict(seen: Observed): number {
  const { early, later, one, two } = seen;
  console.log(
    `late_answer: daemon stopped ${seen.stoppedMs} ms after the requests were sent; before the continue pane 1 held ${JSON.stringify(early[0])} and pane 2 ${JSON.stringify(early[1])}`,
  );
  console.log(
    `late_answer: after the continue pane 2 drew its row ${when(two)} (${JSON.stringify(later[1])}); pane 1 drew its row ${when(one)} (${JSON.stringify(later[0])})`,
  );
  console.log(
    `late_answer: the focus was pane ${String(seen.focusBefore)} before the continue and pane ${String(seen.focusAfter)} after the last answer`,
  );
  const faults: Array<[boolean, string]> = [
    [early[0].length + early[1].length > 0, "an answer came while the daemon was stopped"],
    [two.atMs === null || one.atMs === null, "an answer never landed"],
    [
      drew(later[1], "tone set to") || drew(later[0], "length set to"),
      "an answer landed in the other pane",
    ],
    [seen.focusBefore !== 1 || seen.focusAfter !== 1, "the focus moved"],
  ];
  const broken = faults.filter(([bad]) => bad).map(([, why]) => why);
  console.log(
    broken.length === 0
      ? "late_answer: ok — each late answer landed in the pane that sent it, with the focus in pane 1 throughout"
      : `late_answer: FAIL — ${broken.join("; ")}`,
  );
  return broken.length === 0 ? 0 : 1;
}

async function probe(
  app: ElectronApplication,
  launch: Launch,
  plant: HangPlant | null,
): Promise<number> {
  const win = await app.firstWindow({ timeout: 30_000 });
  const net = new Network();
  await net.watchClient(win, 1); // before the page's own scripts run where they can (sprint 707)
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1512, 945);
  });
  const api = daemonAt(new URL(win.url()).origin);
  const sessions: [string, string] = [
    await createSession(api, "late-answer-1", smallWorkspace("late1"), false),
    await createSession(api, "late-answer-2", smallWorkspace("late2"), false),
  ];
  await attachPanes(win, sessions);
  await checkFocusReadable(win);
  const code = verdict(await lateAnswers(win, launch.state));
  const held = await heldRequests("late_answer", net, [1], plant);
  return code === 0 && held.length > 0 ? 1 : code;
}

/** Every INVARIANT_BROKEN the launch's main wrote, as a rule name: a stopped daemon may break a
 * timing rule, and it is printed, not judged. */
function breaksOf(state: string): string[] {
  const traces = join(state, "electron", "logs", "traces");
  const out: string[] = [];
  if (!existsSync(traces)) return out;
  for (const boot of readdirSync(traces)) {
    const file = join(traces, boot, "main.jsonl");
    if (!existsSync(file)) continue;
    forEachJsonlLine(file, (line) => {
      if (line.includes('"INVARIANT_BROKEN"'))
        out.push((JSON.parse(line) as { payload: { rule: string } }).payload.rule);
    });
  }
  return out;
}

async function main(): Promise<void> {
  const launch = launchArgs({ plantsBreaks: true });
  let code = 2;
  const plant = watchDaemon(launch);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  try {
    code = await probe(app, launch, plant);
  } catch (err) {
    console.error(
      `late_answer: FAIL (no verdict) — ${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    signalDaemon(launch.state, "SIGCONT");
    await app.close().catch(() => undefined);
    plant?.stop();
  }
  console.log(
    `late_answer: INVARIANT_BROKEN in main.jsonl: ${JSON.stringify(breaksOf(launch.state))}`,
  );
  launch.cleanup({ keep: code !== 0 });
  process.exit(code);
}

void main();
