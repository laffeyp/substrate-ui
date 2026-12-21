// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The language-load gate (sprint 663 and its round 2; connection-architecture refactor, stage 1).
// The window asks `GET /api/session/<id>/language` on every attach and after every `Returned`
// (run_controller.ts refreshLanguage); on a large record the daemon re-profiles every text,
// composed prompts first (TARGET-2026-12-02-connection-architecture- language-stage.md, the cost
// table: 128.5 s on a 370 MB record). Each such request holds one of Chromium's six connections to
// the daemon for its whole duration, which is how the 2026-11-29 freeze came about. Sprints 550-552
// added a per-session switch that answers the empty view at once and leaves the cost with the
// switch on; sprint 648 made concurrent requests for one record size share one computation. Neither
// shortens the computation. This gate puts that cost in the running Electron app, from source,
// under the load that caused the freeze, and is the test stage 7 (the window host folds the
// language view, and the window sends no `/language` after frames) must turn green.
//
// The record. Nothing is read from ~/.substrate*. The gate generates it through the app's own
// daemon: a session on the deterministic driver takes turns whose messages are long prose, so the
// kernel itself writes UserMessage, PromptComposed (the composed prompt carries the message again,
// and the system text), ModelReply, LanguageProfile and Returned frames, and the session stays
// resumable. Sizing: the gate first measures the route's cost per sent character on a small session
// (LANGUAGE_CAL_TURNS turns of LANGUAGE_CAL_CHARS characters, one /language answer timed), then
// sends enough characters that the answer should take LANGUAGE_TARGET_S seconds (15, 1.5 times the
// 10 s floor the card names). The large record's own first answer is then timed from outside the
// window; under 10 s the record is too small for this machine and the gate stops with exit 2 and
// the numbers.
//
// The route, from this process (outside the window's pool), on the large record:
//   switch on:  the first answer takes at least 10 s (the cost); a second request for the same
//               record size is answered from the cache; two requests sent together after the record
//               grows share one computation (sprint 648).
//   switch off: the route answers the empty view in under 100 ms, twice, without reading the
//   record.
//
// The load, in the Electron window (the same for both switches). Three session panes: pane 1 is the
// large session, panes 2 and 3 stream (a bash turn that prints a line every 0.2 s for five minutes,
// as sprint 657's gate does). Three streams and the editor's two watch streams hold five of
// Chromium's six connections to the daemon (sprint 657: three panes and an editor settle every step
// in under 400 ms), so one connection is left for everything else the window asks. Pane 1 attaches
// first, so its /language starts while the rest goes on. Then, with that first request computing:
// panes 2 and 3 attach and take their turns; a message sent in pane 1 whose turn ends at once (the
// record grows, `Returned` fires `refreshLanguage` again, round 2 item 1); `/language open` and the
// Language lens chip (item 2); then the editor in pane 2, on its own workspace, with what a person
// does there (library/editor_load_exercise.ts `exercise`: tree, open, type and save, a 100,000-line
// file, slice reads, the file watch, search). Each step has the bound sprint 657 gives it (5 s for
// a read, 2 s for a watch change, 10 s for an attach).
//
// How the requests are read (sprint 701; before it the gate read Chromium's network, which has
// carried no /language request since cards 681 to 691 moved every request into the window host).
// Two observers, both from harness/library/ (request_tracker.ts, daemon_relay.ts). The tracker
// (`Network.watchClient`, sprint 695) reads each request where the page hands it over, the pane
// client's `fetchJson`, and the page's network beside it; a /language request is a `Tracked` with
// its send time, its answer and its end, and one queued in the host behind others is held from the
// call, as the page sees it. The daemon relay (`watchDaemon`, sprint 697) sits in front of the
// daemon's socket and sees each request as the daemon does: the first byte of the answer, whether
// it was whole, and when the host cut the socket. The switch-off bound (100 ms) is checked on both.
//
// Verdict. A step that misses its bound is a miss. Exit 1 when some step missed, a /language
// request of the large pane was outstanding for at least 10 s, and at least one other request (an
// editor read, a pane attach) waited behind it for a second or more; the output names the language
// request's age, how many it held at once, and each request that waited. Exit 2 when a step missed
// and the language request is not the explanation, or the run itself failed. Exit 0 when every step
// held. With the switch off (LANGUAGE_LOAD_SWITCH=off), every /language request of the large pane
// must also settle within 100 ms (the route reads no record) and the lens must draw its off state.
// With the switch on, the gate ends by turning the switch off from the lens header, as a person
// does, and checks the route and the lens again.
//
// Today (sprint 703's run): LANGUAGE_LOAD_SWITCH=off and =on both exit 0. With the switch on the
// gate prints the /language requests the large pane held and nothing waits behind them, because a
// held request has its own agent in the window host (sprint 675). The lens header follows the
// switch (sprint 703: `LanguageView.tsx` reads `languageEnabled` through `useLanguageEnabled`, so a
// flip redraws the header with no envelope); before sprint 703 the header stayed "language on"
// after the switch flipped and that step was the one it missed (exit 2). It is not in
// gates:electron now; at stage 7 it joins, with the window sending no `/language` after frames.
// SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { PaneDrawnConnection } from "../../src/renderer/vocabulary/signals.gen";
import { GraphMode } from "../../src/renderer/views/meta_state";
import {
  daemonLanguage,
  heldMs,
  languageRequests,
  longest,
  peakHeld,
  printDaemonSide,
  printLanguage,
  waitedBehind,
} from "../gates/hosts/language_request_reading";
import { launchArgs, type Launch } from "../library/launch";
import { TARGET_S, TURN_CHARS, calibrate, generate } from "../library/language_record_sizing";
import { printVerdicts, READ_BOUND, Steps, sleep, pollUntil } from "../library/step_verdicts";
import { waitForApp } from "../library/window_reading";
import { daemonAt } from "../library/daemon_client";
import { watchDaemon } from "../library/daemon_relay";
import type { DaemonWatch } from "../library/daemon_relay_contract";
import { editorWorkspace, exercise, type Ctx } from "../library/editor_load_exercise";
import { QUIT_BOUND, quit } from "../library/main_process_driving";
import {
  clickPane,
  paneState,
  sendFromPane,
  splitLargest,
  startAttach,
} from "../library/pane_driving";
import { Network, reportTracker } from "../library/request_tracker";
import {
  ATTACH_BOUND,
  createSession,
  smallWorkspace,
  type Session,
} from "../library/streaming_sessions";
import {
  EMPTY_MS,
  FLOOR_MS,
  lensDrawsOff,
  routeSwitchOff,
  routeSwitchOn,
  toggleOffFromLens,
} from "./language_load_switch_checks";

const SWITCH = process.env.LANGUAGE_LOAD_SWITCH ?? "on";

const STREAM_BOUND = 10_000;

const net = new Network();
let relay: DaemonWatch | null = null;
const steps = new Steps(
  () => `${net.streamsOpen(1).length} streams open`,
  () =>
    net
      .pendingNow()
      .map(
        (entry) =>
          `${entry.method} ${entry.path} (${entry.type}), pending ${Date.now() - entry.t0} ms`,
      ),
);
const verdicts = steps.verdicts;

const connected = (win: Page, pane: number, session: string) =>
  pollUntil(
    `pane ${pane} connected`,
    STREAM_BOUND,
    () => paneState(win, pane),
    (state) =>
      state?.sessionId === session && state.connection === String(PaneDrawnConnection.CONNECTED),
  );

async function attachStreaming(win: Page, pane: number, session: string): Promise<void> {
  await splitLargest(win, pane);
  await startAttach(win, pane, session);
  await steps.step(`pane ${pane} stream attached`, ATTACH_BOUND, async () => {
    await connected(win, pane, session);
  });
}

async function triggers(win: Page): Promise<void> {
  await steps.step(
    "a message sent in the large pane ends its turn at once",
    READ_BOUND,
    async () => {
      await clickPane(win, 1);
      await sendFromPane(win, 1, "ok");
      await pollUntil(
        "the large pane's turn parked",
        READ_BOUND * 2,
        () => paneState(win, 1),
        (state) => !!state?.parkReason,
      );
    },
  );
  await sleep(400);
  await steps.step("/language open in the large pane", READ_BOUND, async () => {
    await sendFromPane(win, 1, "/language open");
    await win.locator('[data-lang="1"]').first().waitFor({ state: "visible", timeout: READ_BOUND });
  });
  await sleep(400);
  await steps.step("the Language lens chip clicked again", READ_BOUND, async () => {
    await win.locator(`[data-lens-chip="${GraphMode.Structure}"]`).first().click();
    await sleep(300);
    await win.locator(`[data-lens-chip="${GraphMode.Language}"]`).first().click();
    await win.locator('[data-lang="1"]').first().waitFor({ state: "visible", timeout: READ_BOUND });
  });
  await steps.step("the meta view closed, the panes drawn again", READ_BOUND, async () => {
    await win.keyboard.press("Meta+m");
    await win.locator('[data-pane="2"]').first().waitFor({ state: "visible", timeout: READ_BOUND });
  });
}

async function loadedPhase(
  app: ElectronApplication,
  win: Page,
  api: Session,
  large: string,
  shots: string,
): Promise<number> {
  const roots = [editorWorkspace("lang"), smallWorkspace("lang-b")];
  const streaming = await Promise.all(
    roots.map((root, index) => createSession(api, `language-load-stream-${index + 2}`, root, true)),
  );
  const mark = Date.now();
  await startAttach(win, 1, large);
  await steps.step("pane 1 (the large session) attached", ATTACH_BOUND, async () => {
    await connected(win, 1, large);
  });
  await attachStreaming(win, 2, streaming[0]);
  await attachStreaming(win, 3, streaming[1]);
  for (const session of streaming)
    void api
      .post(`/api/session/${session}/turn`, { text: "run the script" })
      .catch(() => undefined);
  for (const pane of [2, 3]) {
    const before = (await paneState(win, pane))?.envelopes ?? 0;
    await steps.step(`pane ${pane} receives its streaming turn`, ATTACH_BOUND, async () => {
      await pollUntil(
        `pane ${pane} envelopes grow`,
        ATTACH_BOUND,
        () => paneState(win, pane),
        (state) => (state?.envelopes ?? 0) >= before + 5,
      );
    });
  }
  console.log(
    `language_load: loaded — ${net.streamsOpen(1).length} streams open before the editor; /language requests so far ${languageRequests(net, large).length}`,
  );
  await triggers(win);
  const ctx: Ctx = {
    win,
    net,
    steps,
    save: () =>
      app.evaluate(({ Menu }) => {
        Menu.getApplicationMenu()?.getMenuItemById("menu-save")?.click();
      }),
  };
  const state = await paneState(win, 2);
  await exercise(ctx, {
    root: state?.workspacePath ?? roots[0],
    session: streaming[0],
    pane: 2,
    label: "editor",
  });
  await win.screenshot({ path: join(shots, "end.png") });
  if (SWITCH === "off") {
    await steps.step(
      "every /language request of the large pane settles within 100 ms",
      EMPTY_MS,
      () => {
        const slow = languageRequests(net, large).filter((entry) => heldMs(entry) > READ_BOUND);
        if (slow.length > 0)
          return Promise.reject(
            new Error(
              `${slow.length} of ${languageRequests(net, large).length} took the page over ${READ_BOUND} ms to settle: ${slow.map((entry) => `${heldMs(entry)} ms`).join(", ")}`,
            ),
          );
        const late = daemonLanguage(relay, large).filter(
          (entry) => entry.answeredAt === null || entry.answeredAt - entry.seenAt > EMPTY_MS,
        );
        if (late.length > 0)
          return Promise.reject(
            new Error(
              `${late.length} of ${daemonLanguage(relay, large).length} /language request(s) at the daemon's socket were not answered within ${EMPTY_MS} ms`,
            ),
          );
        return Promise.resolve();
      },
    );
    await steps.step("the lens draws its off state", READ_BOUND, async () => {
      await clickPane(win, 1);
      if (
        !(await win
          .locator('[data-lang="1"]')
          .first()
          .isVisible()
          .catch(() => false))
      )
        await sendFromPane(win, 1, "/language open");
      await win
        .locator('[data-lang="1"]')
        .first()
        .waitFor({ state: "visible", timeout: READ_BOUND });
      await lensDrawsOff(win);
    });
  }
  return mark;
}

function printFailure(session: string, language: boolean): void {
  const requests = languageRequests(net, session);
  const held = requests.filter((entry) => heldMs(entry) >= FLOOR_MS);
  const waited = waitedBehind(net, held);
  const failed = verdicts.filter((entry) => !entry.ok);
  console.error(
    `language_load: FAIL (${language ? "language" : "not the language"}, switch ${SWITCH}) — ${failed.length} step(s) missed; ${requests.length} /language request(s) of the large pane, ${held.length} held a connection for at least ${FLOOR_MS} ms (longest ${longest(requests)} ms, at most ${peakHeld(requests)} outstanding at once); ${waited.length} request(s) waited behind them`,
  );
  for (const entry of waited)
    console.error(
      `  waited: ${entry.method} ${entry.path} (${entry.type}) sent while /language was outstanding, ${(entry.tResponse ?? Date.now()) - entry.t0} ms to ${entry.tResponse === null ? "no answer" : "its answer"}`,
    );
  for (const entry of failed)
    console.error(
      `  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}${entry.pending?.length ? `; ${entry.pending.length} pending then` : ""}`,
    );
}

function verdict(session: string): number {
  const requests = languageRequests(net, session);
  if (verdicts.every((entry) => entry.ok)) {
    console.log(
      `language_load: ok (switch ${SWITCH}) — every step held; the large pane sent ${requests.length} /language request(s), the longest held ${longest(requests)} ms`,
    );
    return 0;
  }
  const held = requests.filter((entry) => heldMs(entry) >= FLOOR_MS);
  const language =
    held.length > 0 &&
    waitedBehind(net, held).length > 0 &&
    verdicts.some((entry) => !entry.ok && entry.name !== "quit");
  printFailure(session, language);
  return language ? 1 : 2;
}

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  const win = await app.firstWindow({ timeout: 30_000 });
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1512, 945);
  });
  const origin = new URL(win.url()).origin;
  net.watch(win, origin, 1);
  const api = daemonAt(origin);
  const sizing = await calibrate(api, origin, launch);
  const large = await generate(api, launch, sizing);
  if (SWITCH === "on") await routeSwitchOn(api, origin, launch, large, steps);
  else await routeSwitchOff(origin, large, steps);
  const mark = await loadedPhase(app, win, api, large, shots);
  await pollUntil(
    "no /language request still outstanding",
    240_000,
    () => Promise.resolve(languageRequests(net, large).filter((entry) => entry.tEnd === null)),
    (open) => open.length === 0,
  ).catch(() => undefined);
  if (SWITCH === "on") await toggleOffFromLens(win, origin, large, steps, net);
  await reportTracker("language_load", net, steps, [1], null);
  printVerdicts("language_load", verdicts);
  printLanguage(net, large, mark);
  printDaemonSide(relay, large, mark);
  for (const entry of waitedBehind(
    net,
    languageRequests(net, large).filter((item) => heldMs(item) >= FLOOR_MS),
  ))
    console.log(
      `  waited behind /language: ${entry.method} ${entry.path} (${entry.type}), ${(entry.tResponse ?? Date.now()) - entry.t0} ms`,
    );
  console.log(
    `language_load: sizing — ${sizing.usPerChar.toFixed(3)} us per sent character; ${sizing.turns * TURN_CHARS} characters sent in ${sizing.turns} turns of ${TURN_CHARS} (${sizing.chars} wanted for ${TARGET_S} s)`,
  );
  await quit(app, launch, steps, QUIT_BOUND, "language_load");
  return verdict(large);
}

async function main(): Promise<void> {
  if (SWITCH !== "on" && SWITCH !== "off")
    throw new Error(`LANGUAGE_LOAD_SWITCH=${SWITCH}: "on" or "off"`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-663-${stamp}-${SWITCH}`);
  mkdirSync(shots, { recursive: true });
  const launch = launchArgs();
  const probe = watchDaemon(launch);
  relay = probe;
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`language_load: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts("language_load", verdicts);
  } finally {
    console.log(`language_load: ${probe.describe()}`);
    probe.stop();
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
