// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The fan-out and polls gate (sprint 670; connection-architecture refactor, stage 1; inventory rows
// C11, C12, C13, C14, C16, S01, S02). A turn can start work that the window then watches by polling
// and by opening panes:
//   - refreshTasks (run_controller.ts) runs on each `bash*` ToolResult and each BackgroundTaskEnded
//     and re-arms every 3 s while a task runs (C11); refreshRuns runs at attach and on
//     TopologyRunStarted/Ended and re-arms every 2 s while a run runs (C12); refreshChildren runs
//     when a `delegate` call is made and when it returns and re-arms every 500 ms while a call is
//     open (C13). None has an in-flight guard.
//   - each delegate child opens a pane that attaches by session (attachExisting, pane_grid.ts
//     openDelegate: a stream, a manifest, a runs read, a graph read, a language read; S02) and
//     each run opens a pane that attaches by path (attachRun, pane_grid.ts openRun,
//     streamRecordByPath; S01). Each is one more stream in the pool of six.
// Card 657's one bash returns at the turn's end and its sessions call no delegate or build, so it
// loads none of these.
//
// What it drives, in one window: PANES session panes (default 2) whose turns stream
// (library/streaming_sessions.ts STREAM_COMMAND), the first on a workspace with the editor's files;
// then one more pane, the fan-out session, whose script is one `delegate` with three children, two
// `build` calls, and one `bash` in the background form that runs for 30 s. Its message is sent from
// the input bar when FANOUT_TURNS=window and from this process when FANOUT_TURNS=node (every
// streaming turn follows the same mode, as in cards 657, 664 and 669). The window then opens a pane
// per child and per run.
//
// What it measures, each request named: the polls' rate by route (/children, /runs, /tasks: count,
// rate, median gap, the most held open at once) and, from the window's own events, how many panes
// the fan-out opened and when each child's and run's stream attached; whether each new pane's
// attach and boot loaders settled within 10 s; the pool's occupancy (streams open, streams waiting,
// turn POSTs held, other requests pending, and Chromium's connections to the daemon by lsof) at
// each step; then `/run stop` and the activity line's task stop, each timed to its answer; then, in
// the first pane, the editor opening a file, saving, searching and watching, with each read timed.
//
// What it asserts: every child and run pane attaches within 10 s of its start; no request of a new
// pane's boot waits over 10 s; the stop requests settle within 5 s; no editor read waits over 5 s.
// The poll rates are reported either way, as the baseline stage 7 must bring to zero requests: with
// FANOUT_STAGE=7 the gate also fails when any /tasks, /runs or /children request leaves the window.
// Exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.
//
// The window holds at most eight panes (src/renderer/surface/tiling.ts MAX_PANES). The fan-out
// needs PANES + 1 + 3 + 2, so with PANES above 2 the app itself refuses the panes that do not fit
// ("eight panes are open; close one", a line in the caller's transcript). The gate counts the panes
// the app could open and asserts on those; the refusals are reported, not asserted. Run with
// PANES=1..4 to see where the pool of six first runs out.
//
// T4 (src/main/invariants) breaks for each pane the editor hides while it folds (BLACKBOARD
// 2026-12-05, card 667); the editor is opened in pane 1, so a T4 for any other pane is counted and
// reported, and any other break fails the run. Drivers are in harness/library/, shared with
// connection_budget.ts, four_windows_load.ts and write_rate.ts. Sprint 695: the polls, the stops
// and the new panes' attach reads are the controller's, which run in the pane's window host, and
// the editor's run in the window's; the gate reads them at the client boundary
// (`Network.watchClient`) beside the page's network, so the poll rates below count the requests
// there. SHAKEOUT_APP=<Substrate.app> runs the bundle. It joins gates:electron at milestone 1.

import { join } from "node:path";
import { _electron as electron, type ElectronApplication } from "playwright";
import { Signal } from "../../src/renderer/vocabulary/signals.gen";
import { windowRecords, fileServiceRecords } from "../library/trace_reading";
import { launchArgs, type Launch } from "../library/launch";
import { runFolder } from "../library/run_folder";
import {
  judgeBreaks,
  printFailure,
  printVerdicts,
  type BreakJudgement,
} from "../library/step_verdicts";
import { Timeline, allPollRequests, pollRates, type Born } from "./fan_out_timeline";
import { watchDaemon } from "../library/daemon_relay";
import type { HangPlant } from "../library/daemon_relay_contract";
import { isTurnPost, pendingLine, reportTracker } from "../library/request_tracker";
import { ATTACH_BOUND } from "../library/streaming_sessions";
import {
  PANES,
  TURNS,
  STOP_BOUND,
  CHILDREN,
  RUNS,
  MAX_PANES,
  net,
  pool,
  waitingLines,
  steps,
  type Rig,
  setUp,
  capacity,
  verdictOf,
  fanOut,
  stopTask,
  editorReads,
} from "./fanout_and_polls_scene";

const STAGE = process.env.FANOUT_STAGE ?? "";
let plant: HangPlant | null = null;

function bornPanes(timeline: Timeline): [string, Born][] {
  return [
    ...[...timeline.children].map(
      ([sid, born]) => [`child ${sid.slice(2, 10)}`, born] as [string, Born],
    ),
    ...timeline.runs.map((run) => [`run ${run.runId}`, run.born] as [string, Born]),
  ];
}

function judgeOne(name: string, born: Born, fits: boolean, t0: number): void {
  const opened =
    born.paneSeen === null
      ? "no pane opened"
      : `pane ${born.pane} opened ${born.paneSeen - born.startAt} ms after its start`;
  const took = born.attached === null ? null : born.attached - born.startAt;
  console.log(
    `  ${name}: started at +${born.startAt - t0} ms; ${opened}; stream ${took === null ? "never attached" : `attached ${took} ms after its start`}${fits ? "" : "; the window holds eight panes, so the app refuses this one"}`,
  );
  if (fits)
    verdictOf(
      `${name} attached within 10 s of its start`,
      ATTACH_BOUND,
      took,
      "the pane's stream attaching",
    );
}

function judgePanes(): void {
  const { timeline, t0 } = rigRef;
  const room = capacity();
  const born = bornPanes(timeline);
  console.log(
    `fanout_and_polls: the fan-out opened ${born.filter(([, b]) => b.pane !== null).length} pane(s) of ${CHILDREN + RUNS} wanted; the window holds ${MAX_PANES}, ${PANES + 1} were taken before it, so the app could open ${room.children} child pane(s) and ${room.runs} run pane(s)`,
  );
  let child = 0;
  let run = 0;
  for (const [name, b] of born) {
    const index = name.startsWith("child") ? ++child : ++run;
    judgeOne(name, b, index <= (name.startsWith("child") ? room.children : room.runs), t0);
  }
  if (room.children - child > 0)
    verdictOf(
      `${room.children - child} more child pane(s) announced`,
      0,
      null,
      "the child announcement",
    );
  if (room.runs - run > 0)
    verdictOf(`${room.runs - run} more run pane(s) announced`, 0, null, "the run announcement");
  const first = Math.min(...born.map(([, b]) => b.startAt), Date.now());
  const stuck = net.tracked.filter(
    (entry) =>
      entry.win === 1 &&
      entry.t0 >= first &&
      entry.type !== "eventsource" &&
      !isTurnPost(entry) &&
      entry.tResponse === null &&
      Date.now() - entry.t0 > ATTACH_BOUND,
  );
  steps.verdicts.push({
    name: "no request of the new panes' boot waits over 10 s",
    bound: ATTACH_BOUND,
    ms: stuck.reduce((worst, entry) => Math.max(worst, Date.now() - entry.t0), 0),
    ok: stuck.length === 0,
    why: `${stuck.length} request(s) sent since the fan-out waited over 10 s`,
    streams: "",
    ...(stuck.length
      ? {
          pending: stuck.map(
            (entry) => `${entry.method} ${entry.path} pending ${Date.now() - entry.t0} ms`,
          ),
        }
      : {}),
  });
}

let rigRef: Rig & { t0: number };

function printTrace(launch: Launch): void {
  const records = windowRecords(launch);
  const count = (tag: Signal) => records.filter((record) => record.name === String(tag)).length;
  const opened = (cause: string) =>
    records.filter(
      (record) => record.name === String(Signal.PANE_OPENED) && record.payload.cause === cause,
    ).length;
  const runsAttached = records.filter(
    (record) =>
      record.name === String(Signal.RECORD_OPENED) &&
      record.payload.how === "run" &&
      record.payload.outcome === "attached",
  ).length;
  console.log(
    `fanout_and_polls: trace — DELEGATE_CHILD_STARTED ${count(Signal.DELEGATE_CHILD_STARTED)}; RUN_STARTED ${count(Signal.RUN_STARTED)}; PANE_OPENED delegate ${opened("delegate")}, run ${opened("run")}; RECORD_OPENED run attached ${runsAttached}; STREAM_ATTACHED ${count(Signal.STREAM_ATTACHED)}`,
  );
  const names = fileServiceRecords(launch, [
    Signal.FILES_LISTED,
    Signal.FILE_READ,
    Signal.FILES_SEARCHED,
  ]).map((record) => record.name);
  console.log(
    `fanout_and_polls: trace — the file service wrote ${names.filter((name) => name === String(Signal.FILES_LISTED)).length} FILES_LISTED, ${names.filter((name) => name === String(Signal.FILE_READ)).length} FILE_READ, ${names.filter((name) => name === String(Signal.FILES_SEARCHED)).length} FILES_SEARCHED`,
  );
  const room = capacity();
  const checks: [string, number, number][] = [
    ["DELEGATE_CHILD_STARTED", count(Signal.DELEGATE_CHILD_STARTED), CHILDREN],
    ["RUN_STARTED", count(Signal.RUN_STARTED), RUNS],
    ["PANE_OPENED delegate", opened("delegate"), room.children],
    ["PANE_OPENED run", opened("run"), room.runs],
    ["RECORD_OPENED run attached", runsAttached, room.runs],
  ];
  for (const [name, seen, want] of checks) {
    steps.verdicts.push({
      name: `the trace holds ${name} x ${want}`,
      bound: want,
      ms: seen,
      ok: seen === want,
      why: `${name} was written ${seen} time(s), ${want} expected`,
      streams: "",
    });
  }
}

const BREAKS: BreakJudgement = {
  gate: "fanout_and_polls",
  isExpected: (entry) => entry.rule === "T4" && entry.pane !== 1,
  describe: (expected) => `${expected.length} T4 for a pane behind the editor`,
  failure: 2,
};

function poolSum(): string {
  const room = capacity();
  const streams = PANES + 1 + room.children + room.runs;
  const held =
    TURNS === "window"
      ? `, and the window's turns hold ${PANES + 1} POSTs, ${streams + PANES + 1} connections in all`
      : "";
  return `the fan-out needs ${PANES} streaming + 1 fan-out + ${room.children} child + ${room.runs} run = ${streams} streams${held}, against the pool of six (Chromium held at most ${pool.peak})`;
}

function finish(pending: string[]): number {
  const missed = steps.verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(
      `fanout_and_polls: ok — passes with ${PANES} streaming pane(s), turns from the ${TURNS}: every child and run pane attached within ${ATTACH_BOUND} ms, both stops settled within ${STOP_BOUND} ms, the editor's reads settled; ${poolSum()}. Raise PANES to find where the pool of six first runs out.`,
    );
    return 0;
  }
  const waiting = pending.length > 0 || missed.some((entry) => (entry.pending ?? []).length > 0);
  const kind = waiting ? "requests pending" : "nothing pending";
  printFailure(
    "fanout_and_polls",
    kind,
    `${PANES} streaming pane(s), turns from the ${TURNS}; ${poolSum()}`,
    pending,
    missed,
  );
  return waiting ? 1 : 2;
}

async function guarded(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    steps.verdicts.push({
      name: `${name} ran to its end`,
      bound: 0,
      ms: 0,
      ok: false,
      why: (err as Error).message.split("\n")[0],
      streams: "",
      pending: waitingLines(),
    });
  }
}

async function run(
  app: ElectronApplication,
  shots: string,
): Promise<{ code: number; pending: string[] }> {
  const rig = await setUp(app);
  rigRef = { ...rig, t0: Date.now() };
  await fanOut(rig);
  await guarded("the task stop", () => stopTask(rig, shots));
  judgePanes();
  await guarded("the editor's reads", () => editorReads(rig, app));
  await rig.timeline.end();
  const polls = pollRates(net, rig.fan);
  console.log(
    `fanout_and_polls: ${polls} poll request(s) for the fan-out session, ${allPollRequests(net)} for every pane; the pool's occupancy at each step:`,
  );
  for (const line of pool.log) console.log(`  ${line}`);
  if (STAGE === "7") {
    const leaving = allPollRequests(net);
    steps.verdicts.push({
      name: "no /tasks, /runs or /children request leaves the window (stage 7)",
      bound: 0,
      ms: leaving,
      ok: leaving === 0,
      why: `${leaving} poll request(s) left the window`,
      streams: "",
    });
  }
  await reportTracker("fanout_and_polls", net, steps, [1], plant);
  const pending = net
    .pendingNow()
    .filter((entry) => !isTurnPost(entry) && entry.type !== "eventsource")
    .map((entry) => pendingLine(entry));
  return { code: 0, pending };
}

async function main(): Promise<void> {
  if (TURNS !== "node" && TURNS !== "window")
    throw new Error(`FANOUT_TURNS=${String(process.env.FANOUT_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1)
    throw new Error(
      `PANES=${String(process.env.PANES)}: one streaming pane at least, the editor's`,
    );
  const shots = runFolder("sprint-670", `${PANES}-panes-${TURNS}`);
  const launch = launchArgs({ plantsBreaks: true });
  plant = watchDaemon(launch);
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
    printVerdicts("fanout_and_polls", steps.verdicts);
    code = finish(pending);
  } catch (err) {
    console.error(`fanout_and_polls: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts("fanout_and_polls", steps.verdicts);
  }
  code = judgeBreaks(launch.state, code, BREAKS);
  launch.cleanup({ keep: code !== 0 });
  process.exit(code);
}

void main();
