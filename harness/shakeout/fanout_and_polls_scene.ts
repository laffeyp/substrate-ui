// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Streaming panes, fan-out and stop requests, followed by the editor reads.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication, Page } from "playwright";
import { PaneDrawnConnection } from "../../src/renderer/vocabulary/signals.gen";
import { waitForApp } from "../library/window_reading";
import { scratchDir } from "../library/scratch_folders";
import { clickMenuItem, setContentSize } from "../library/main_process_driving";
import { READ_BOUND, Steps, sleep, pollUntil } from "../library/step_verdicts";
import { PoolOccupancy } from "./pool_occupancy";
import { TICK, Timeline } from "./fan_out_timeline";
import { daemonAt } from "../library/daemon_client";
import { editorWorkspace, exercise } from "../library/editor_load_exercise";
import { paneState, sendFromPane, splitPane, startAttach } from "../library/pane_driving";
import { Network, pendingLine, type Tracked } from "../library/request_tracker";
import {
  ATTACH_BOUND,
  REPLY_BOUND,
  createSession,
  smallWorkspace,
  startStreams,
  type Session,
  type TurnStart,
} from "../library/streaming_sessions";

export const PANES = Number(process.env.PANES ?? 2);
export const TURNS = (process.env.FANOUT_TURNS ?? "node") as TurnStart;
const OBSERVE_MS = Number(process.env.FANOUT_OBSERVE_MS ?? 9_000);
export const STOP_BOUND = 5_000;
export const CHILDREN = 3;
export const RUNS = Number(process.env.FANOUT_BUILDS ?? 2);
export const MAX_PANES = 8;
const BACKGROUND_SECONDS = 30;
const START_BOUND = 3 * REPLY_BOUND;

export const net = new Network();
export const pool = new PoolOccupancy(net, "fanout_and_polls");
export const waitingLines = () => net.pendingNow().map((entry) => pendingLine(entry));
export const steps = new Steps(undefined, waitingLines);

const FAN_SCRIPT = [
  [
    "delegate",
    [
      {
        children: Array.from({ length: CHILDREN }, (_, index) => ({
          name: `kid${index + 1}`,
          task: `say hello from child ${index + 1}`,
        })),
      },
    ],
  ],
  ...[{ task: "look at a.txt" }, { task: "look again", files: ["a.txt"] }]
    .slice(0, RUNS)
    .map((card) => ["build", [card]]),
  ["bash", [`sleep ${BACKGROUND_SECONDS}`, 120, true]],
];

export interface Rig {
  win: Page;
  api: Session;
  fan: string;
  fanPane: number;
  timeline: Timeline;
  editorRoot: string;
  editorSession: string;
}

export async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await setContentSize(app);
  const origin = new URL(win.url()).origin;
  pool.port = new URL(origin).port;
  net.watch(win, origin, 1);
  const api = daemonAt(origin);
  const editorRoot = editorWorkspace("fan");
  const roots = [
    editorRoot,
    ...Array.from({ length: PANES - 1 }, (_, index) => smallWorkspace(`fan${index + 2}`)),
  ];
  const streamers = await Promise.all(
    roots.map((root, index) => createSession(api, `fanout-${index + 1}`, root, true)),
  );
  const folder = scratchDir("fanout-");
  writeFileSync(join(folder, "a.txt"), "a file for the builds to look at\n");
  const made = await api.post("/api/session", {
    driver: "deterministic",
    name: "fanout",
    workspace: folder,
    driver_params: { script: FAN_SCRIPT },
  });
  const fan = made.session_id as string;
  await startStreams(win, api, steps, streamers, "", TURNS);
  const fanPane = PANES + 1;
  await splitPane(win, fanPane);
  await startAttach(win, fanPane, fan);
  await steps.step(
    `pane ${fanPane} (the fan-out session) stream attached`,
    ATTACH_BOUND,
    async () => {
      await pollUntil(
        `pane ${fanPane} connected`,
        ATTACH_BOUND,
        () => paneState(win, fanPane),
        (state) =>
          state?.sessionId === fan && state.connection === String(PaneDrawnConnection.CONNECTED),
      );
    },
  );
  const known = new Set(Array.from({ length: fanPane }, (_, index) => index + 1));
  return {
    win,
    api,
    fan,
    fanPane,
    timeline: new Timeline(win, fanPane, known),
    editorRoot,
    editorSession: streamers[0],
  };
}

export function capacity(): { children: number; runs: number } {
  const room = Math.max(0, MAX_PANES - (PANES + 1));
  return { children: Math.min(CHILDREN, room), runs: Math.min(RUNS, Math.max(0, room - CHILDREN)) };
}

export const verdictOf = (
  name: string,
  bound: number,
  ms: number | null,
  what: string,
  extra: string[] = [],
) => {
  const ok = ms !== null && ms <= bound;
  steps.verdicts.push({
    name,
    bound,
    ms: ms ?? bound,
    ok,
    why: ms === null ? `${what} never happened` : `${what} took ${ms} ms`,
    streams: "",
    ...(ok ? {} : { pending: [...waitingLines(), ...extra] }),
  });
};

export async function fanOut(rig: Rig): Promise<void> {
  const { win, api, fan, fanPane, timeline } = rig;
  const room = capacity();
  pool.record("before the fan-out message");
  timeline.begin();
  const sentAt = Date.now();
  if (TURNS === "node")
    void api.post(`/api/session/${fan}/turn`, { text: "fan out" }).catch(() => undefined);
  else
    await steps.step("the fan-out pane sends its message", READ_BOUND, () =>
      sendFromPane(win, fanPane, "fan out"),
    );
  const children = steps.step(
    `the delegate call starts its ${CHILDREN} children`,
    START_BOUND,
    async () => {
      await pollUntil(
        "children announced",
        START_BOUND,
        () => Promise.resolve(timeline.children.size),
        (count) => count >= CHILDREN,
      );
      pool.record(`${CHILDREN} children announced, ${Date.now() - sentAt} ms after the message`);
    },
  );
  const runs =
    RUNS > 0
      ? steps
          .step(`the ${RUNS} builds start their runs`, START_BOUND, async () => {
            await pollUntil(
              "runs announced",
              START_BOUND,
              () => Promise.resolve(timeline.runs.length),
              (count) => count >= RUNS,
            );
          })
          .then(() => undefined)
      : Promise.resolve();
  await Promise.all([children, RUNS > 0 ? stopRun(rig) : Promise.resolve(), runs]);
  const lastStart = Math.max(
    ...[...timeline.children.values()].map((born) => born.startAt),
    ...timeline.runs.map((run) => run.born.startAt),
    Date.now(),
  );
  const settleBy = lastStart + ATTACH_BOUND + 1_000;
  const expected = () => room.children + room.runs;
  const attachedNow = () =>
    [...timeline.children.values()].filter((born) => born.attached !== null).length +
    timeline.runs.filter((run) => run.born.attached !== null).length;
  while (Date.now() < settleBy && attachedNow() < expected()) await sleep(TICK);
  pool.record(
    `panes attached or past their bound, ${attachedNow()} of ${expected()} the app could open`,
  );
}

async function stopRun(rig: Rig): Promise<void> {
  const { win, fan, fanPane, timeline } = rig;
  const listed = await pollUntil(
    "the pane lists a run",
    START_BOUND,
    () => Promise.resolve(timeline.fan()?.runs ?? []),
    (rows) => rows.length > 0,
  ).catch(() => []);
  if (listed.length === 0) {
    steps.verdicts.push({
      name: "/run stop settles within 5 s",
      bound: STOP_BOUND,
      ms: 0,
      ok: false,
      why: "the pane listed no run within 30 s of the message",
      streams: "",
      pending: waitingLines(),
    });
    return;
  }
  const target = listed[listed.length - 1].run_id;
  const live = listed.some((run) => run.running);
  const since = Date.now();
  const asked = () =>
    net.tracked.find(
      (entry) =>
        entry.method === "POST" &&
        entry.t0 >= since &&
        entry.path === `/api/session/${fan}/runs/${target}/stop`,
    );
  if (live)
    await win.evaluate(
      `(function () { void window.__vm.get(${fanPane}).commands.submitLine("/run stop"); return null; })()`,
    );
  if (live) await sleep(500);
  if (!asked())
    await win.evaluate(
      `(function () { void window.__vm.get(${fanPane}).listing.stopRun(${JSON.stringify(target)}); return null; })()`,
    );
  const ms = await pollUntil(
    "the stop request answered",
    STOP_BOUND,
    () => Promise.resolve(asked() ?? null),
    (found) => found !== null && found.tResponse !== null,
  ).then(
    (entry) => ((entry as Tracked).tResponse as number) - since,
    () => null,
  );
  const sent = asked();
  verdictOf(
    "/run stop settles within 5 s",
    STOP_BOUND,
    ms,
    `the stop of ${target} (${live ? "listed running; typed as /run stop" : "ended before it could be typed; sent by stopRun"}), from the start to the answer (${sent ? `request sent ${sent.t0 - since} ms after` : "request never sent"})`,
  );
  pool.record("after the run stop");
}

export async function stopTask(rig: Rig, shots: string): Promise<void> {
  const { win, fan, timeline } = rig;
  const listed = await steps.step(
    "the activity line lists the background task",
    START_BOUND,
    async () => {
      await pollUntil(
        "a running task",
        START_BOUND,
        () => Promise.resolve(timeline.fan()?.tasks.some((task) => task.running) ?? false),
        (shown) => shown,
      );
    },
  );
  await win.screenshot({ path: join(shots, "fan-out.png") });
  pool.record("the task listed, every fan-out pane open");
  if (!listed) return;
  await sleep(OBSERVE_MS);
  const since = Date.now();
  const task = await win.evaluate<string>(
    `(function () { var link = document.querySelector("[data-vm-task-stop]"); if (!link) return ""; var id = link.getAttribute("data-vm-task-stop"); link.click(); return id; })()`,
  );
  const asked = () =>
    net.tracked.find(
      (entry) =>
        entry.method === "POST" &&
        entry.t0 >= since &&
        /\/tasks\/[^/]+\/stop$/.test(entry.path) &&
        entry.path.includes(encodeURIComponent(fan)),
    );
  let ms: number | null = null;
  try {
    const entry = (await pollUntil(
      "the task stop answered",
      STOP_BOUND,
      () => Promise.resolve(asked() ?? null),
      (found) => found !== null && found.tResponse !== null,
    )) as Tracked;
    ms = (entry.tResponse as number) - since;
  } catch {
    ms = null;
  }
  verdictOf(
    "the task stop settles within 5 s",
    STOP_BOUND,
    ms,
    `the stop of task ${task || "(link gone)"}, from the click to the answer`,
  );
  const gone = await pollUntil(
    "the task no longer running",
    STOP_BOUND,
    () => Promise.resolve(timeline.fan()?.tasks.some((row) => row.running) ?? false),
    (still) => !still,
  ).then(
    () => true,
    () => false,
  );
  console.log(
    `fanout_and_polls: the stopped task ${gone ? "left the activity line" : "was still listed as running 5 s after the answer"}`,
  );
  pool.record("after the task stop");
}

export async function editorReads(rig: Rig, app: ElectronApplication): Promise<void> {
  const { win, editorRoot, editorSession } = rig;
  const ctx = { win, net, steps, save: () => clickMenuItem(app, "menu-save") };
  pool.record("before the editor reads");
  await exercise(ctx, {
    root: (await paneState(win, 1))?.workspacePath ?? editorRoot,
    session: editorSession,
    pane: 1,
    label: "editor",
  });
  pool.record("after the editor reads");
}
