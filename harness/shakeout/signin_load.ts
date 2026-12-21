// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The sign-in card under load (sprint 671; connection-architecture refactor, stage 1; inventory
// rows C20, D20, D21, D22, D23, D24, E03). The sign-in card is the one place the window holds a
// long stream and sends a request per keystroke:
//   - picking a CLI driver in an unbound pane asks GET /api/cli/<cli>/status (run_controller.ts
//     maybeOpenAuthPrompt, C20); a not-signed-in answer appends an AuthPrompt row, which the pane
//     draws once the picks bind it (no session is open yet: the card holds no session stream, and
//     openSession carries the row over when a message opens one);
//   - SignInTerminal POSTs .../pty/start (D20), opens GET .../pty/stream/<sid> (E03, open until the
//     CLI exits), POSTs .../pty/stdin/<sid> for each keystroke (D23, not serialized: a fast typist
//     has several in flight), GETs status again when the stream's `exit` event arrives (D21), and
//     POSTs .../pty/close/<sid> on cancel and on unmount (D24, D22).
// harness/shakeout/cli_login_signals.ts answers every one of these calls in the page, so the daemon
// is not in it, and tests/test_pty_routes_characterization.py pins the routes on an idle daemon.
// Neither loads the window's requests under the pool.
//
// What it drives, in one Electron window from source, against the real daemon: pane 1 (the boot
// pane) and pane 2 stay unbound with their driver rosters loaded (a new pane loads its roster when
// it is made, so a pane made once the pool is full cannot list a CLI at all); PANES (default 6)
// session panes, in panes 3 and up, stream turns as card 657 builds them
// (library/streaming_sessions.ts STREAM_COMMAND), so the pool of six is full; then, in pane 1, a
// person picks the CLI driver, the card draws, and the person types twenty characters at 50 ms and
// Enter, and the scripted CLI exits; then in pane 2 a second card is started and cancelled.
//
// The CLI: a script named `codex` in a directory of the gate's own, put first on the daemon's PATH
// for this launch. It answers `codex login status` with "Not logged in" and runs
// tests/fixtures/fake_cli.py (card 653's scripted child, mode `echo`: it prints `Enter code: `,
// reads one line, prints it back, exits 0) for `codex login`. SUBSTRATE_CLI_ADAPTERS names `codex`
// alone, so the roster lists the stand-in and no other CLI on the machine, and SHELL is
// `/usr/bin/true`, so main's login-shell probe (src/main/login_path.ts probeShellPath) restores no
// PATH that would put the machine's own `codex` first. No real CLI runs and no sign-in matters.
//
// What it measures, each request named: the status probe and the card's draw (from the click on the
// CLI's row); the pty start and the first stream frame; each of twenty keystrokes' echo (from the
// page's keydown to the byte drawn in the card) and the most stdin requests in flight at once; the
// exit, the second status, and (second card) the cancel's close.
//
// What it asserts (a miss names the requests still pending): the card is drawn within 5 s of the
// pick; the first frame within 5 s of the start; each typed byte echoes within 2 s; the exit shows
// within 2 s of Enter. Added by this gate, with the card's own 5 s: the second status and the
// cancel's close each answer within 5 s. The trace then holds, in the card's pane,
// CLI_STATUS_CHECKED authed false, CLI_LOGIN_PROMPTED and CLI_LOGIN_FINISHED (signed_in or failed
// for the first card, dismissed for the cancelled one).
//
// Both turn modes, as in cards 657, 664, 669 and 670: SIGNIN_TURNS=node (default) starts each
// streaming turn from this process, a request outside the window's pool; SIGNIN_TURNS=window sends
// it from the pane's input bar, so each running turn's POST holds a connection beside its stream.
// Exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending. T4
// (src/main/invariants) breaks for a pane that is behind and draws nothing for 1 s; every T4
// is counted and reported, and any other INVARIANT_BROKEN fails the run (exit 2 when nothing else
// did), as card 670 does.
//
// PANES runs 1 to 6 (the window holds eight panes: PANES + the two card panes). When the gate
// passes it says so and runs itself at the larger PANES to name the smallest at which it fails;
// SIGNIN_SWEEP=1 runs it at 1 to 6 and names the smallest that fails. Drivers are
// harness/library/, shared with connection_budget.ts, four_windows_load.ts, write_rate.ts and
// fanout_and_polls.ts. Sprint 695: the status probe is the controller's request (the pane's host)
// and the card's start, stream, stdin and close are the window link's (cards 690 and 691), so none
// reaches Chromium's network; the gate reads them at the client boundary (`Network.watchClient`)
// beside the page's network. SHAKEOUT_APP=<Substrate.app> runs the bundle. It joins gates:electron
// at milestone 1.

import { join } from "node:path";
import { _electron as electron, type ElectronApplication } from "playwright";
import { CliLoginFinishedOutcome, Signal } from "../../src/renderer/vocabulary/signals.gen";
import { windowRecords } from "../library/trace_reading";
import { launchArgs, type Launch } from "../library/launch";
import { standInCli } from "../library/scripted_cli_fixture";
import { runFolder } from "../library/run_folder";
import { smallestFailing, type SweepGate } from "../library/pane_count_sweep";
import {
  judgeBreaks,
  printFailure,
  printVerdicts,
  type BreakJudgement,
} from "../library/step_verdicts";
import { watchDaemon } from "../library/daemon_relay";
import type { HangPlant } from "../library/daemon_relay_contract";
import { isTurnPost, pendingLine, reportTracker } from "../library/request_tracker";
import {
  CLI,
  PANES,
  TURNS,
  CARD_A,
  CARD_B,
  CARD_BOUND,
  FRAME_BOUND,
  ECHO_BOUND,
  EXIT_BOUND,
  ANSWER_BOUND,
  net,
  waitingLines,
  steps,
  pool,
  setUp,
  openCard,
  typeAndExit,
  cancelCard,
} from "./signin_load_scene";

const MAX_PANES = 8;
let plant: HangPlant | null = null;

async function run(app: ElectronApplication, shots: string): Promise<string[]> {
  const { win } = await setUp(app);
  pool.record("the streams open");
  await win.screenshot({ path: join(shots, "panes.png") }).catch(() => undefined);
  const first = await openCard(win, CARD_A, "card 1");
  if (first) await typeAndExit(win, CARD_A, shots, first);
  const second = await openCard(win, CARD_B, "card 2");
  if (second) await cancelCard(win, CARD_B, second);
  await win.screenshot({ path: join(shots, "end.png") }).catch(() => undefined);
  console.log("signin_load: the pool's occupancy at each step:");
  for (const line of pool.log) console.log(`  ${line}`);
  await reportTracker("signin_load", net, steps, [1], plant);
  return net
    .pendingNow()
    .filter((entry) => !isTurnPost(entry) && entry.type !== "eventsource")
    .map((entry) => pendingLine(entry));
}

function printTrace(launch: Launch): void {
  const records = windowRecords(launch);
  const named = (name: Signal) =>
    records.filter((record) => record.name === String(name) && record.payload.driver === CLI);
  console.log(
    `signin_load: trace — CLI_STATUS_CHECKED ${named(Signal.CLI_STATUS_CHECKED).length}, CLI_LOGIN_PROMPTED ${named(Signal.CLI_LOGIN_PROMPTED).length}, CLI_LOGIN_FINISHED ${
      named(Signal.CLI_LOGIN_FINISHED)
        .map((record) => `${String(record.payload.outcome)} pane ${String(record.pane_id)}`)
        .join(", ") || "0"
    }; STREAM_ATTACHED ${records.filter((record) => record.name === String(Signal.STREAM_ATTACHED)).length}`,
  );
  const check = (name: string, seen: number, want: number) =>
    steps.verdicts.push({
      name: `the trace holds ${name}`,
      bound: want,
      ms: seen,
      ok: seen === want,
      why: `${seen} written, ${want} expected`,
      streams: "",
    });
  for (const pane of [CARD_A, CARD_B]) {
    const mine = (name: Signal) => named(name).filter((record) => record.pane_id === pane);
    check(
      `CLI_STATUS_CHECKED authed false in pane ${pane}`,
      mine(Signal.CLI_STATUS_CHECKED).filter((record) => record.payload.authed === false).length,
      1,
    );
    check(`CLI_LOGIN_PROMPTED in pane ${pane}`, mine(Signal.CLI_LOGIN_PROMPTED).length, 1);
    const finished = mine(Signal.CLI_LOGIN_FINISHED).map((record) =>
      String(record.payload.outcome),
    );
    const allowed: string[] =
      pane === CARD_A
        ? [CliLoginFinishedOutcome.SIGNED_IN, CliLoginFinishedOutcome.FAILED]
        : [CliLoginFinishedOutcome.DISMISSED];
    check(
      `CLI_LOGIN_FINISHED ${allowed.join(" or ")} once in pane ${pane}`,
      finished.filter((outcome) => allowed.includes(outcome)).length,
      1,
    );
  }
}

function poolSum(): string {
  const held = TURNS === "window" ? `, and the window's turns hold ${PANES} POSTs` : "";
  return `${PANES} streaming pane(s) hold ${PANES} streams${held}; each card adds its status probe, its pty start and its pty stream, and a keystroke its stdin POST, against the pool of six (Chromium held at most ${pool.peak})`;
}

function finish(pending: string[]): number {
  const missed = steps.verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(
      `signin_load: ok — passes with ${PANES} streaming pane(s), turns from the ${TURNS}: both cards drew within ${CARD_BOUND} ms, their first frames within ${FRAME_BOUND} ms, every keystroke echoed within ${ECHO_BOUND} ms, the exit showed within ${EXIT_BOUND} ms, the second status and the cancel answered within ${ANSWER_BOUND} ms; ${poolSum()}.`,
    );
    return 0;
  }
  const waiting = pending.length > 0 || missed.some((entry) => (entry.pending ?? []).length > 0);
  printFailure(
    "signin_load",
    waiting ? "requests pending" : "nothing pending",
    `${PANES} streaming pane(s), turns from the ${TURNS}; ${poolSum()}`,
    pending,
    missed,
  );
  return waiting ? 1 : 2;
}

const BREAKS: BreakJudgement = {
  gate: "signin_load",
  isExpected: (entry) => entry.rule === "T4",
  describe: (expected) =>
    `${expected.length} T4${expected.length ? ` (panes ${expected.map((entry) => String(entry.pane)).join(", ")})` : ""}`,
  failure: 2,
};

const SWEEP: SweepGate = {
  name: "signin_load",
  script: __filename,
  childVariable: "SIGNIN_CHILD",
  sweepVariable: "SIGNIN_SWEEP",
  timeoutMinutes: 15,
};

function standInLaunch(): Launch {
  const bin = standInCli(CLI, "signin-bin-", "signin_load");
  const launch = launchArgs({ plantsBreaks: true });
  launch.options.env.PATH = `${bin}:${process.env.PATH ?? ""}`;
  launch.options.env.SHELL = "/usr/bin/true";
  launch.options.env.SUBSTRATE_CLI_ADAPTERS = CLI;
  return launch;
}

async function drive(launch: Launch, shots: string): Promise<number> {
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let pending: string[] = [];
  try {
    pending = await run(app, shots);
  } catch (err) {
    console.error(`signin_load: FAIL (no verdict) — ${(err as Error).message}`);
    steps.verdicts.push({
      name: "the run reached its end",
      bound: 0,
      ms: 0,
      ok: false,
      why: (err as Error).message.split("\n")[0],
      streams: "",
      pending: waitingLines(),
    });
    pending = waitingLines();
  } finally {
    await app.close().catch(() => undefined);
  }
  try {
    printTrace(launch);
    printVerdicts("signin_load", steps.verdicts);
    return finish(pending);
  } catch (err) {
    console.error(`signin_load: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts("signin_load", steps.verdicts);
    return 2;
  }
}

function checkEnvironment(): void {
  if (TURNS !== "node" && TURNS !== "window")
    throw new Error(`SIGNIN_TURNS=${String(process.env.SIGNIN_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1 || PANES > MAX_PANES - 2)
    throw new Error(
      `PANES=${String(process.env.PANES)}: 1 to ${MAX_PANES - 2} (the window holds ${MAX_PANES} panes, and two are the cards')`,
    );
}

async function main(): Promise<void> {
  checkEnvironment();
  if (process.env.SIGNIN_SWEEP === "1") {
    const failing = smallestFailing(SWEEP, 1, MAX_PANES - 2);
    console.log(
      `signin_load: sweep — ${failing === null ? `the gate passes at every PANES from 1 to ${MAX_PANES - 2}` : `the smallest PANES at which the gate does not pass is ${failing}`} (turns from the ${TURNS})`,
    );
    process.exit(failing === null ? 0 : 1);
  }
  const shots = runFolder("sprint-671", `${PANES}-panes-${TURNS}`);
  const launch = standInLaunch();
  plant = watchDaemon(launch);
  const code = judgeBreaks(launch.state, await drive(launch, shots), BREAKS);
  plant?.stop();
  launch.cleanup({ keep: code !== 0 });
  if (code === 0 && !process.env.SIGNIN_CHILD) {
    const failing = smallestFailing(SWEEP, PANES + 1, MAX_PANES - 2);
    console.log(
      `signin_load: passes today at PANES=${PANES}; ${failing === null ? `it also passes at every larger PANES up to ${MAX_PANES - 2}, the most the window holds, so no PANES fails` : `the smallest PANES at which it fails is ${failing}`}`,
    );
  }
  process.exit(code);
}

void main();
