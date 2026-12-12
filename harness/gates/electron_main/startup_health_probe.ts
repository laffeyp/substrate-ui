// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { _electron as electron, type ElectronApplication } from "playwright";
import { AppQuitRequestedCause, Signal, WindowOpenedCause } from "../../../electron/signals.gen";
import { fakeDaemon, type Answer, type DaemonLog } from "../../fixtures/electron_main/fake_daemon";
import { launchArgs } from "../../library/launch";
import { closeAndWait, closing } from "../../library/main_process_driving";
import { launchOptions } from "../../library/planted_host";
import { failed, type Step } from "../../library/step_verdicts";
import { mainRecords, recordsOf, type MainRec } from "../../library/trace_reading";
import { until } from "../../shakeout/lib/window_load";

export const PAGE_PATH = "/?atom-transcript=1&electron=1";
/** What main.ts waits and polls by: HEALTH_TIMEOUT_MS, HEALTH_POLL_MS and the request's own
 * `timeout`. */
const HEALTH_TIMEOUT_MS = 15_000;
const HEALTH_POLL_MS = 200;
const HEALTH_REQUEST_TIMEOUT_MS = 500;

const STEPS: Answer[] = [503, 404, 301, "hang", 500];

/** Every poll got the answer planned for it, was a GET for the daemon's own address, and the page
 * was asked for after the 200. */
function answerFindings(log: DaemonLog[], port: number | undefined, url: string): string[] {
  const health = log.filter((entry) => entry.kind === "health");
  const planned = [...STEPS, 200];
  const lastHealth = log.map((entry) => entry.kind).lastIndexOf("health");
  const page = log.findIndex((entry) => entry.kind === "page");
  return failed([
    [
      JSON.stringify(health.map((entry) => entry.answer)) === JSON.stringify(planned),
      `polls of / drew ${JSON.stringify(health.map((entry) => entry.answer))}, expected ${JSON.stringify(planned)}`,
    ],
    [
      health.every((entry) => entry.method === "GET" && entry.host === `127.0.0.1:${port}`),
      `a poll was not a GET for 127.0.0.1:${port}: ${JSON.stringify(health.map((entry) => `${entry.method} ${entry.host}`))}`,
    ],
    [
      page > lastHealth && lastHealth >= 0,
      "the window did not ask for its page after the 200 on /",
    ],
    [log[page]?.url === PAGE_PATH, `the window asked for ${log[page]?.url}, expected ${PAGE_PATH}`],
    [url === `http://127.0.0.1:${port}${PAGE_PATH}`, `the window's URL is ${JSON.stringify(url)}`],
  ]);
}

/** Polls start HEALTH_POLL_MS after the last, except the two after a cut poll: its 'timeout'
 *  handler and the 'error' that destroy() raises each call retry, so both start together. */
function gapFindings(health: DaemonLog[]): string[] {
  const hang = STEPS.indexOf("hang");
  const problems: string[] = [];
  for (let at = 1; at < health.length; at++) {
    const gap = health[at].t - health[at - 1].t;
    const together = at === hang + 2;
    if (together ? gap > 100 : gap < HEALTH_POLL_MS - 50)
      problems.push(`polls ${at - 1} and ${at} were ${gap} ms apart`);
  }
  return problems;
}

/** The poll that gets no answer is cut by the request's own timeout. */
function cutFindings(log: DaemonLog[], health: DaemonLog[]): string[] {
  const hang = STEPS.indexOf("hang");
  const cut = log.find((entry) => entry.kind === "closed" && entry.n === hang);
  const waited = cut && health[hang] ? cut.t - health[hang].t : -1;
  return failed([
    [
      waited >= HEALTH_REQUEST_TIMEOUT_MS - 50 && waited <= HEALTH_REQUEST_TIMEOUT_MS + 700,
      `the poll with no answer was cut after ${waited} ms; its timeout is ${HEALTH_REQUEST_TIMEOUT_MS} ms`,
    ],
  ]);
}

function startOrderFindings(main: MainRec[], port: number | undefined): string[] {
  const order = main
    .filter((rec) =>
      [Signal.SERVER_SPAWNED, Signal.SERVER_BOUND, Signal.WINDOW_OPENED].includes(rec.name),
    )
    .map((rec) => rec.name);
  return failed([
    [
      JSON.stringify(order) ===
        JSON.stringify([Signal.SERVER_SPAWNED, Signal.SERVER_BOUND, Signal.WINDOW_OPENED]),
      `main's records ran ${JSON.stringify(order)}`,
    ],
    [
      recordsOf(main, Signal.WINDOW_OPENED)[0]?.payload.cause === WindowOpenedCause.BOOT,
      "WINDOW_OPENED cause is not boot",
    ],
    [
      recordsOf(main, Signal.SERVER_BOUND)[0]?.payload.port === port,
      `SERVER_BOUND names a port other than ${port}`,
    ],
  ]);
}

async function windowUrl(app: ElectronApplication): Promise<string> {
  try {
    const win = await app.firstWindow({ timeout: 45_000 });
    await win.waitForLoadState("load");
    return win.url();
  } catch {
    return "";
  }
}

/** Part 1, first run: every status but 200 draws another poll; the window opens after the 200. */
export async function healthOnlyOn200(ui: string | null): Promise<Step> {
  const launch = launchArgs();
  const fake = fakeDaemon(launch, STEPS, 200);
  const app = await electron.launch({
    ...launchOptions(launch, ui),
    env: fake.env,
    timeout: 60_000,
  });
  const url = await windowUrl(app);
  await closeAndWait(app, 60_000).catch(() => undefined);
  const log = fake.log();
  const port = log.find((entry) => entry.kind === "listening")?.port;
  const health = log.filter((entry) => entry.kind === "health");
  const problems = [
    ...answerFindings(log, port, url),
    ...gapFindings(health),
    ...cutFindings(log, health),
    ...startOrderFindings(mainRecords(launch), port),
  ];
  launch.cleanup({ keep: problems.length > 0 });
  const gaps = health.slice(1).map((entry, at) => entry.t - health[at].t);
  return {
    problems: problems.map((message) => `health probe, first run: ${message}`),
    seen: `a daemon that answers ${JSON.stringify(STEPS)} then 200 on /: ${health.length} polls, gaps ${gaps.join("/")} ms, the page asked for after the 200 at ${PAGE_PATH}`,
  };
}

interface Box {
  title: string;
  content: string;
  at: number;
}
/** The box main shows when startup fails, recorded on stderr (which outlives the app: main quits
 * within a poll of the box). */
function recordBoxes(app: ElectronApplication): Box[] {
  const boxes: Box[] = [];
  let pending = "";
  app.process().stderr?.on("data", (chunk: Buffer) => {
    pending += chunk.toString();
    const lines = pending.split("\n");
    pending = lines.pop() as string;
    for (const line of lines)
      if (line.startsWith("GATE_BOX "))
        boxes.push(JSON.parse(line.slice("GATE_BOX ".length)) as Box);
  });
  return boxes;
}

/** T2: a window must open within 15 s of SERVER_BOUND; a boot that never gets one breaks it, once.
 */
function brokenFindings(main: MainRec[]): string[] {
  const broken = recordsOf(main, Signal.INVARIANT_BROKEN);
  const context = broken[0]?.payload.context as
    { state: { from: { name: string }; waited_ms: number } } | undefined;
  return failed([
    [
      broken.length === 1 &&
        broken[0].payload.rule === "T2" &&
        context?.state.from.name === Signal.SERVER_BOUND &&
        (context.state.waited_ms ?? 0) >= HEALTH_TIMEOUT_MS,
      `INVARIANT_BROKEN was ${JSON.stringify(broken.map((rec) => rec.payload.rule))}, expected T2 once, waiting on SERVER_BOUND for 15 s`,
    ],
  ]);
}

function neverUpFindings(boxes: Box[], log: DaemonLog[], main: MainRec[]): string[] {
  const health = log.filter((entry) => entry.kind === "health");
  const waited = boxes[0].at - health[0].t;
  return failed([
    [
      waited >= HEALTH_TIMEOUT_MS - 100 && waited <= HEALTH_TIMEOUT_MS + 3_000,
      `the box came ${waited} ms after the first poll; HEALTH_TIMEOUT_MS is ${HEALTH_TIMEOUT_MS}`,
    ],
    [
      boxes.length === 1 && boxes[0].title === "Substrate could not start",
      `the box was ${JSON.stringify(boxes)}`,
    ],
    [
      boxes[0].content.includes(`server health-check timed out after ${HEALTH_TIMEOUT_MS}ms`),
      `the box's text was ${JSON.stringify(boxes[0].content)}`,
    ],
    [
      health.length >= 45 && health.length <= 80,
      `${health.length} polls in ${waited} ms; one every ${HEALTH_POLL_MS} ms is about ${Math.round(HEALTH_TIMEOUT_MS / (HEALTH_POLL_MS + 5))}`,
    ],
    [
      health.every((entry) => entry.answer === 503) && !log.some((entry) => entry.kind === "page"),
      "a poll was answered other than 503, or the window asked for its page",
    ],
    [!main.some((rec) => rec.name === Signal.WINDOW_OPENED), "a window opened"],
    [
      recordsOf(main, Signal.APP_QUIT_REQUESTED)[0]?.payload.cause ===
        AppQuitRequestedCause.STARTUP_FAILED,
      "APP_QUIT_REQUESTED cause is not startup_failed",
    ],
    [
      recordsOf(main, Signal.SERVER_EXITED)[0]?.payload.expected === true,
      "SERVER_EXITED expected is not true",
    ],
  ]);
}

/** Part 1, second run: a daemon that never answers 200 ends startup after HEALTH_TIMEOUT_MS. */
export async function healthNeverUp(): Promise<Step> {
  // plantsBreaks: this boot breaks T2 on its own, and the gate asserts it.
  const launch = launchArgs({ plantsBreaks: true });
  const fake = fakeDaemon(launch, [], 503);
  const app = await electron.launch({ ...launch.options, env: fake.env, timeout: 60_000 });
  const boxes = recordBoxes(app);
  const quit = closing(app, 90_000);
  await app.evaluate(({ dialog }) => {
    dialog.showErrorBox = (title: string, content: string) => {
      process.stderr.write(`GATE_BOX ${JSON.stringify({ title, content, at: Date.now() })}\n`);
    };
  });
  await until(
    "the startup-failed box",
    45_000,
    () => Promise.resolve(boxes.length),
    (count) => count > 0,
  );
  await quit;
  const log = fake.log();
  const main = mainRecords(launch);
  const problems = [...neverUpFindings(boxes, log, main), ...brokenFindings(main)];
  launch.cleanup({ keep: problems.length > 0 });
  const health = log.filter((entry) => entry.kind === "health");
  return {
    problems: problems.map((message) => `health probe, second run: ${message}`),
    seen: `a daemon that answers 503 to every poll: ${health.length} polls, the box ${boxes[0].at - health[0].t} ms after the first, APP_QUIT_REQUESTED startup_failed, no window, and one INVARIANT_BROKEN T2 (no window within 15 s of SERVER_BOUND)`,
  };
}
