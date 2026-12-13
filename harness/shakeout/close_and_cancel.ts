// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Closing a pane releases its requests, and a request has a deadline (sprint 673;
// connection-architecture refactor, stage 1; inventory gap row "closing a pane or window with
// requests in flight; no deadline"). Before sprint 692 no request the window sent had a deadline or
// a cancel. Now every request runs in its window host, which gives it a deadline from the call
// (web/transport/route_family.ts: a table per route family, none for the held turn POST and
// /language) and cancels the ones that only read when their pane closes (the host answers `closed`
// with what it cancelled, and the page writes REQUEST_CANCELLED from that). This gate is that
// claim's test. It joins gates:electron at milestone 1, with part 2 on.
//
// Sprint 692 retargeted it onto card 695's tracker (library/request_tracker.ts
// `Network.watchClient`): the held request is a pane client's `fetchJson`, which Chromium no longer
// sees, so `seen`, `ended` and `occupancy` read the tracker's list (the client's calls, the page's
// network) and the trace. The host's socket to the daemon is cut by its abort, which the trace tag
// reports and harness/request_deadlines.ts shows at the socket (a stub daemon sees its connection
// cut); this gate cannot see the host's sockets.
//
// The held request. One the daemon takes a long time to answer and that does not end with the
// session: GET /api/session/<id>/language on a record large enough that the answer takes at least
// 10 s (the window asks it at attach). Closing a pane with a live session also sends POST .../end
// (App.tsx closePaneNow), which would end a held POST /turn and hide the result, so the held
// request is not a turn. Nothing is read from ~/.substrate*: the record is generated at gate time
// through the app's own daemon (deterministic driver, turns whose messages are long prose; the same
// method as language_load.ts, which exports nothing and runs itself on import, so the sizing is
// written again here) and removed with the launch.
//
// What it drives, in Electron from source: PANES (default 4) session panes whose turns stream
// (library/streaming_sessions.ts startStreams, card 657's STREAM_COMMAND), and in order:
//   part 3 first, with window 1 idle: a second window (File > New Window) attaches the large
//   session in its pane 1, its /language request
//     is held, and the window is reloaded with webContents.reload() (the call electron/main.ts:791
//     makes on a recovery). Within 2 s the old page's stream and request must have ended (the
//     reloaded page restores its pane and asks again, so the pool is not empty afterwards).
//   part 1: the large session is attached in a further pane of window 1 with the switch on; while
//   its /language request is held the pane
//     closes (the menu item behind ⌘W, "menu-close-pane": the window's key path, since a gate's
//     windows take no key focus). Within 2 s the request must end in the window's network events
//     (Playwright requestfailed or finished: an abort) and Chromium's occupancy must fall by the
//     stream and the request.
//   part 2, only with DEADLINE_MS set (the probe's value: 5000): /language has no deadline in the
//   table, so the gate gives its family one
//     through the page's route-deadline table (web/transport/route_family.ts), and the same
//     request, with the pane left open, ends at the deadline with the typed timeout
//     (REQUEST_TIMED_OUT for the pane with route_family language and deadline_ms equal to
//     DEADLINE_MS, in the window's trace) and is not sent again in a loop. Unset, the gate says
//     "deadline part skipped". What the pane draws for the failure is not named anywhere yet
//     (loadLanguage drops a failed answer without a mark); the gate prints the pane's state at the
//     timeout and asserts the trace tag.
// WINDOWS=1 is the control: one window, a session small enough that its /language answers at once,
// so no request is held; the pane closes, and the stream must be released within 2 s. It exits 0
// today. WINDOWS=2 (default) holds the request and runs part 3.
//
// What it measures, each request named: the request, its age at the close, the occupancy before the
// close (the window's streams open and requests pending as the tracker reads them, and Chromium's
// connections, which the host's requests no longer use) and 2 s after, whether it ended, the /end
// the close sends (answered, not cancelled), and the trace's STREAM_CLOSED and PANE_CLOSED for the
// pane and REQUEST_CANCELLED (pane_closed, language) for the held read, with none for the /end.
//
// Both turn modes, as in cards 657, 664, 669 to 672: CLOSE_TURNS=node (default) starts each
// streaming turn from this process; CLOSE_TURNS=window sends it from the pane's input bar, so each
// running turn's POST holds a connection beside its stream (each pane then holds two of the six, so
// the pane that holds the request attaches only at PANES=1 today: at PANES=4 its own session
// manifest queues behind the pool and the gate says so, exit 2). Exit 0 pass, 1 a part missed with
// a request pending, 2 a failure with nothing pending or a premise that did not hold (the record
// too small to hold the request, a pane that did not close). T4 (electron/main/invariants) is
// counted and reported; any other INVARIANT_BROKEN fails the run (exit 2 when nothing else did).
//
// PANES runs 1 to 5. When the gate passes it runs itself at the larger PANES to name the smallest
// at which it fails; CLOSE_SWEEP=1 runs it at 1 to 5 and names the smallest that fails. Drivers are
// harness/library/, shared with connection_budget.ts, four_windows_load.ts and the load gates of
// cards 663 to 672. SHAKEOUT_APP=<Substrate.app> runs the bundle.
//
// Sprint 697: the gate reads the daemon's side. Cards 692 and 695 made the page's evidence (the
// tracker's entry, the trace tag) the host's own account of what it cancelled; none of it shows
// that the host's socket to the daemon was cut, which is the claim. A relay in front of daemon.sock
// (library/daemon_relay.ts `watchDaemon`, in place before the window's first request) forwards
// every byte and records, per request, when it came, when the daemon first answered it, whether
// the answer was complete, and when the host closed its end of the connection (the relay closes
// its end to the daemon at that moment, so the daemon sees it close). For each of
// the three ways a request's holder goes away:
//   pane close  (part 1): every request of the pane's session the daemon held open when the pane
//               closed has its connection cut within
//     RELEASE_BOUND, and the /end the close sent is answered by the daemon (status 200), not cut;
//   reload      (part 3): the same for the old page's requests when the window's page is reloaded
//               (the window lives, no tag is written);
//   window close (part 4): the reloaded page's requests, with the window then closed (File > Close
//   Window's own path, the window's close()),
//     are cut within RELEASE_BOUND and main writes one REQUEST_CANCELLED (window_closed) for each,
//     by route family, to main.jsonl (vocabulary 0.79; the window host reports what it held and
//     main writes the tag, because the page is gone).
// Each part prints its per-request table: how long the request had been open at the close, how long
// after it the daemon saw the connection cut, and for a survivor its status. A request that stays
// open names itself in the failure ("the host did not cut its socket to the daemon"), exit 1.
//
// CLOSE_PLANT=abort is the planted fault: the host (a scratch copy of dist-main/, as card 668's
// HOST_PLANT=restart-all makes one) still answers each close with the list of what it cancelled,
// and the page still writes REQUEST_CANCELLED, but the host no longer aborts the request or ends
// the stream, so its socket to the daemon stays open. The page-side steps still pass; the
// daemon-side steps must fail naming the request. It exits 1 when the gate fails, 3 when it does
// not.
//
// Stage 4 note (done in sprint 692): the renderer shows no network event for a request the host
// owns; `seen` and `ended` read the tracker's entry for the request and the trace tags
// (REQUEST_CANCELLED, REQUEST_TIMED_OUT).

import { _electron as electron, type ElectronApplication } from "playwright";
import {
  closeReleases,
  deadlineHolds,
  traceChecks,
  type Closed,
} from "../gates/hosts/close_and_cancel_pane";
import { reloadReleases } from "../gates/hosts/close_and_cancel_window";
import {
  DEADLINE_MS,
  RELEASE_BOUND,
  TARGET_S,
  net,
  occupancyText,
  occupancy,
  rig,
  steps,
  waiting,
} from "../gates/hosts/held_request_rig";
import { grow, languagePath, largeSession, smallSession } from "../library/language_record_sizing";
import { launchArgs, type Launch } from "../library/launch";
import { setHandleContentSize } from "../library/main_process_driving";
import { smallestFailing, type SweepGate } from "../library/pane_count_sweep";
import { plantedApp } from "../library/planted_host";
import {
  judgeBreaks,
  printFailure,
  printVerdicts,
  type BreakJudgement,
  pollUntil,
} from "../library/step_verdicts";
import { waitForApp } from "../library/window_reading";
import { daemonAt } from "../library/daemon_client";
import { watchDaemon } from "../library/daemon_relay";
import { reportTracker, timedOut } from "../library/request_tracker";
import {
  createSession,
  smallWorkspace,
  startStreams,
  type TurnStart,
} from "../library/streaming_sessions";

const PANES = Number(process.env.PANES ?? 4);
const MAX_PANES = 5;
const WINDOWS = Number(process.env.WINDOWS ?? 2);
const TURNS = (process.env.CLOSE_TURNS ?? "node") as TurnStart;
const PLANT = process.env.CLOSE_PLANT ?? "";
const PLANTS = ["", "abort"];
const SIZING = { log: "close_and_cancel", session: "close-cancel", workspace: "close" };

// ── the planted fault (CLOSE_PLANT=abort)
// ─────────────────────────────────────────────────────────

/** A folder that launches like the repository does (package.json names dist-main/main.js) with the
 *  window host's two cancels removed from a copy of dist-main/window_host/main.js: a closing pane's
 *  requests are still listed as cancelled and answered `closed`, but the request is not aborted and
 *  the stream is not ended, so the host's socket to the daemon stays open. */
function plantedHost(): string {
  return plantedApp({
    variable: "CLOSE_PLANT",
    prefix: "close-cancel-plant-",
    file: "window_host/main.js",
    edit: (source) => {
      const ABORT = /held\.abort\.abort\(([^;]*)\);/g;
      const END = /stream\.handle\?\.cancel\(why\);/g;
      if ((source.match(ABORT) ?? []).length !== 1 || (source.match(END) ?? []).length !== 1)
        throw new Error(
          "plant: the host's cancel of a held request and of a stream are not in dist-main/window_host/main.js exactly once each; the plant needs its edit points updated",
        );
      return source
        .replace(ABORT, "/* planted: the request is not aborted */")
        .replace(END, "/* planted: the stream is not ended */");
    },
  });
}

// ── the run, the verdicts, the exit code
// ──────────────────────────────────────────────────────────

async function run(
  app: ElectronApplication,
  launch: Launch,
): Promise<{ pending: string[]; closed: Closed | null; windowId: number }> {
  const win = await app.firstWindow({ timeout: 30_000 });
  // Before the page's own scripts run where they can: the window's requests are the host's, and the
  // tracker reads them at the client.
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  const handle = await app.browserWindow(win);
  await setHandleContentSize(handle);
  const windowId = await handle.evaluate((window) => (window as unknown as { id: number }).id);
  rig.origin = new URL(win.url()).origin;
  rig.port = new URL(rig.origin).port;
  net.watch(win, rig.origin, 1);
  const api = daemonAt(rig.origin);
  const held = WINDOWS >= 2;
  const target = held
    ? await largeSession(api, rig.origin, TARGET_S, SIZING)
    : await smallSession(api, SIZING);
  const streaming = await Promise.all(
    Array.from({ length: PANES }, (_, index) =>
      createSession(api, `close-cancel-${index + 1}`, smallWorkspace(`close${index + 1}`), true),
    ),
  );
  // Part 3 runs with window 1 idle: a gate's windows take no key focus, so ⌘W reaches the window
  // main calls current, which is the last one made; with window 2 closed again it is window 1.
  if (held) await reloadReleases(app, launch, api, target);
  await startStreams(win, api, steps, streaming, "", TURNS);
  if (held) await grow(api, target, launch);
  console.log(
    `close_and_cancel: pool — ${PANES} streaming pane(s), turns from the ${TURNS}: ${occupancyText(occupancy(1))}`,
  );
  const closed = await closeReleases(app, win, target, held);
  if (held) await deadlineHolds(win, api, target, launch, windowId);
  // The close's own POST .../end is short; the requests listed as pending are the ones that
  // outlived it.
  await pollUntil(
    "the end requests answered",
    3_000,
    () =>
      Promise.resolve(
        net.pendingNow().filter((entry) => entry.method === "POST" && entry.path.endsWith("/end")),
      ),
    (open) => open.length === 0,
  ).catch(() => undefined);
  // Part 2 gives /language a deadline on purpose and expects it to fire (REQUEST_TIMED_OUT, judged
  // by its own step); that one request is not a held request.
  await reportTracker(
    "close_and_cancel",
    net,
    steps,
    [1],
    rig.relay,
    (entry) => DEADLINE_MS !== null && timedOut(entry) && entry.path === languagePath(target),
  );
  return { pending: waiting(), closed, windowId };
}

function passLine(): string {
  const what =
    WINDOWS >= 2
      ? `closing a pane cancelled its held request (REQUEST_CANCELLED from the host) and left its /end answered, within ${RELEASE_BOUND} ms, a reloaded window freed its connections within ${RELEASE_BOUND} ms, ${DEADLINE_MS === null ? "deadline part skipped" : `the request ended at the ${DEADLINE_MS} ms deadline with the typed timeout`}`
      : `closing a pane freed its stream within ${RELEASE_BOUND} ms, no request held (control)`;
  return `close_and_cancel: ok — ${what}; ${PANES} streaming pane(s), turns from the ${TURNS}.`;
}

/** 0 pass; 1 a part missed with a request pending; 2 a premise missed, or a failure with nothing
 * pending. */
function finish(pending: string[]): number {
  const missed = steps.verdicts.filter((verdict) => !verdict.ok);
  if (missed.length === 0) {
    console.log(passLine());
    return 0;
  }
  const premise = missed.some((verdict) => verdict.name.startsWith("premise"));
  const stuck =
    pending.length > 0 ||
    missed.some(
      (verdict) =>
        (verdict.pending ?? []).length > 0 ||
        verdict.name.includes("the daemon saw the connection"),
    );
  const kind = premise ? "a premise did not hold" : stuck ? "requests pending" : "nothing pending";
  printFailure(
    "close_and_cancel",
    kind,
    `${PANES} streaming pane(s), turns from the ${TURNS}`,
    pending,
    missed,
  );
  if (premise) return 2;
  return stuck ? 1 : 2;
}

const BREAKS: BreakJudgement = {
  gate: "close_and_cancel",
  isExpected: (entry) => entry.rule === "T4",
  describe: (expected) =>
    `${expected.length} T4${expected.length ? ` (panes ${expected.map((entry) => String(entry.pane)).join(", ")})` : ""}`,
  failure: 2,
};

const SWEEP: SweepGate = {
  name: "close_and_cancel",
  script: __filename,
  childVariable: "CLOSE_CHILD",
  sweepVariable: "CLOSE_SWEEP",
  timeoutMinutes: 30,
};

async function drive(launch: Launch): Promise<number> {
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let outcome: { pending: string[]; closed: Closed | null; windowId: number } = {
    pending: [],
    closed: null,
    windowId: 1,
  };
  try {
    outcome = await run(app, launch);
  } catch (err) {
    console.error(`close_and_cancel: FAIL (no verdict) — ${(err as Error).message}`);
    steps.verdicts.push({
      name: "premise: the run reached its end",
      bound: 0,
      ms: 0,
      ok: false,
      why: (err as Error).message.split("\n")[0],
      streams: "",
      pending: waiting(),
    });
    outcome.pending = waiting();
  } finally {
    await app.close().catch(() => undefined);
  }
  try {
    traceChecks(launch, outcome.windowId, outcome.closed);
    printVerdicts("close_and_cancel", steps.verdicts);
    return finish(outcome.pending);
  } catch (err) {
    console.error(`close_and_cancel: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts("close_and_cancel", steps.verdicts);
    return 2;
  }
}

function checkEnvironment(): void {
  if (TURNS !== "node" && TURNS !== "window")
    throw new Error(`CLOSE_TURNS=${String(process.env.CLOSE_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1 || PANES > MAX_PANES)
    throw new Error(`PANES=${String(process.env.PANES)}: 1 to ${MAX_PANES}`);
  if (WINDOWS !== 1 && WINDOWS !== 2)
    throw new Error(
      `WINDOWS=${String(process.env.WINDOWS)}: 1 (the control, no held request) or 2`,
    );
  if (DEADLINE_MS !== null && !(DEADLINE_MS > 0))
    throw new Error(`DEADLINE_MS=${String(process.env.DEADLINE_MS)}: milliseconds`);
}

function sweep(): never {
  const failing = smallestFailing(SWEEP, 1, MAX_PANES);
  console.log(
    `close_and_cancel: sweep — ${failing === null ? `the gate passes at every PANES from 1 to ${MAX_PANES}` : `the smallest PANES at which the gate does not pass is ${failing}`} (turns from the ${TURNS}, WINDOWS=${WINDOWS})`,
  );
  process.exit(failing === null ? 0 : 1);
}

/** With CLOSE_PLANT set, launches the scratch copy of the app whose window host leaves its sockets
 * open. */
function plantLaunch(launch: Launch): void {
  if (!PLANT) return;
  launch.options = { ...launch.options, args: [plantedHost(), ...launch.options.args.slice(1)] };
}

/** A planted run ends here: exit 1 when the gate failed, as it must, 3 when it passed. */
function endPlantedRun(code: number): void {
  if (!PLANT) return;
  console.log(
    `close_and_cancel: planted fault (${PLANT}) — the gate ${code === 0 ? "PASSED, so it does not see the host leave a socket open" : `failed with exit ${code}, as it must`}`,
  );
  process.exit(code === 0 ? 3 : code);
}

async function main(): Promise<void> {
  if (!PLANTS.includes(PLANT)) throw new Error(`CLOSE_PLANT=${PLANT}: "abort" or unset`);
  checkEnvironment();
  if (process.env.CLOSE_SWEEP === "1") sweep();
  // plantsBreaks: cleanup must not exit on a T4; judgeBreaks reads every break.
  const launch = launchArgs({ plantsBreaks: true });
  rig.relay = watchDaemon(launch);
  plantLaunch(launch);
  const code = judgeBreaks(launch.state, await drive(launch), BREAKS);
  rig.relay.stop();
  launch.cleanup({ keep: code !== 0 });
  endPlantedRun(code);
  if (code === 0 && !process.env.CLOSE_CHILD) {
    const failing = smallestFailing(SWEEP, PANES + 1, MAX_PANES);
    console.log(
      `close_and_cancel: passes today at PANES=${PANES}; ${failing === null ? `it also passes at every larger PANES up to ${MAX_PANES}` : `the smallest PANES at which it fails is ${failing}`}`,
    );
  }
  process.exit(code);
}

void main();
