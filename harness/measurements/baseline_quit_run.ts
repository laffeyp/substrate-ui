// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { spawnSync } from "node:child_process";
import { closeSync, fstatSync, openSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { createChecker, type CheckedRecord } from "../../electron/main/invariants/checker";
import { Signal } from "../../web/vocabulary/signals.gen";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { forEachJsonlLine, latestBoot } from "../library/trace_reading";
import { backendPids } from "../library/process_lookup";
import { openNewWindow, setHandleContentSize } from "../library/main_process_driving";
import { daemonAt } from "../library/daemon_client";
import { editorWorkspace, exercise, type Ctx } from "../library/editor_load_exercise";
import { clickPane, setEditor } from "../library/pane_driving";
import { Network } from "../library/request_tracker";
import { Steps, sleep } from "../library/step_verdicts";
import {
  createSession,
  extraSession,
  smallWorkspace,
  startStreams,
  type Session,
} from "../library/streaming_sessions";
import { HOLD_MS, PANES, RESULT_PREFIX } from "./baseline_settings";

const CPU_SAMPLE_MS = 500;
const CALL_TRIALS = 20_000;
const TIMER_CALLS_PER_S = 4;

// ── trace files
// ───────────────────────────────────────────────────────────────────────────────────
interface Stamped {
  wall: number;
  line: string;
  process: string;
  file: string;
}

/** Every record of the launch's latest boot with its `wall` time, in file order within each file.
 */
function stampedRecords(state: string): Stamped[] {
  const boot = latestBoot(state);
  const out: Stamped[] = [];
  for (const file of readdirSync(boot).filter((name) => name.endsWith(".jsonl"))) {
    const process = file === "server.jsonl" ? "server" : file === "main.jsonl" ? "main" : "window";
    forEachJsonlLine(join(boot, file), (line) => {
      const wall = /"wall":"([^"]+)"/.exec(line)?.[1];
      if (wall) out.push({ wall: Date.parse(wall), line, process, file });
    });
  }
  return out;
}

// ── main's CPU, read from outside
// ─────────────────────────────────────────────────────────────────

/** CPU seconds main has used so far, from `ps -o time=` (centisecond resolution: [[h:]m:]s.cc). */
function cpuSeconds(pid: number): number | null {
  const text = (
    spawnSync("ps", ["-p", String(pid), "-o", "time="], { encoding: "utf8" }).stdout || ""
  ).trim();
  if (!text) return null;
  return text.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

class CpuSampler {
  readonly samples: { at: number; cpu: number }[] = [];
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly pid: number) {}
  start(): void {
    const take = () => {
      const cpu = cpuSeconds(this.pid);
      if (cpu !== null) this.samples.push({ at: Date.now(), cpu });
    };
    take();
    this.timer = setInterval(take, CPU_SAMPLE_MS);
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  /** Main's CPU seconds per wall second between the first sample at or after `since` and the last,
   * and the span in seconds. */
  rate(since = 0): { cpuPerSecond: number; seconds: number; cpuSeconds: number } {
    const first = this.samples.find((sample) => sample.at >= since) ?? this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const seconds = (last.at - first.at) / 1000;
    return {
      cpuPerSecond: (last.cpu - first.cpu) / seconds,
      seconds,
      cpuSeconds: last.cpu - first.cpu,
    };
  }
}

// ── the busy page
// ─────────────────────────────────────────────────────────────────────────────────

interface Win {
  no: number;
  page: Page;
  ctx: Ctx;
  sessions: string[];
  extra: string | null;
}

async function adopt(
  app: ElectronApplication,
  page: Page,
  no: number,
  net: Network,
  steps: Steps,
): Promise<Win> {
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  await setHandleContentSize(bw);
  net.watch(page, new URL(page.url()).origin, no);
  // The window's requests run in its window host (cards 681 to 691), so Chromium's network carries
  // none of them. The editor's watch stream is one of them, and the step that waits for it reads
  // the client boundary (library/request_tracker.ts `Network.watchClient`): without this the step
  // threw "the client boundary ... is not watched" in every window of every run (sprint 708).
  await net.watchClient(page, no);
  // File > Save reaches the window main calls current; a gate's windows take no focus, so main's
  // own send is aimed at this one.
  const save = () =>
    bw.evaluate((handle) => {
      (
        handle as unknown as { webContents: { send(channel: string, payload: unknown): void } }
      ).webContents.send("menu:save", null);
    });
  return { no, page, ctx: { win: page, net, steps, save, no }, sessions: [], extra: null };
}

async function openWindows(
  app: ElectronApplication,
  count: number,
  net: Network,
  steps: Steps,
): Promise<Win[]> {
  const wins = [await adopt(app, await app.firstWindow({ timeout: 30_000 }), 1, net, steps)];
  for (let no = 2; no <= count; no++) {
    wins.push(await adopt(app, await openNewWindow(app), no, net, steps));
  }
  return wins;
}

async function makeSessions(api: Session, wins: Win[]): Promise<void> {
  await Promise.all(
    wins.map(async (host) => {
      const roots = [
        editorWorkspace(`b${host.no}`),
        ...Array.from({ length: PANES - 1 }, (_, index) =>
          smallWorkspace(`b${host.no}p${index + 2}`),
        ),
      ];
      host.sessions = await Promise.all(
        roots.map((root, index) =>
          createSession(api, `baselines-w${host.no}-p${index + 1}`, root, true),
        ),
      );
    }),
  );
  wins[wins.length - 1].extra = await createSession(
    api,
    "baselines-extra",
    smallWorkspace("extra"),
    false,
  );
}

export interface QuitResult {
  kind: string;
  windows: number;
  exitMs: number;
  fullMs: number;
  stepsMissed: number;
  stepsTotal: number;
  /** Each step that missed its bound, by name, with the reason the step gave (sprint 708). */
  missed: { name: string; why: string }[];
  busySeconds: number;
  mainCpuPerSecond: number;
  mainCpuSeconds: number;
  holdCpuPerSecond: number;
  recordsChecked: number;
  serverRecords: number;
  recordsPerSecond: number;
  peakRecordsPerSecond: number;
  callUs: number;
  serverRecordUs: number;
  seeUsAll: number;
  readServerMsPerSecond: number;
  checkerMsPerSecond: number;
  invariantBroken: number;
}

/** What main did from `from` to `to`: records checked, and the cost of readServerRecords and of
 * `see`, rebuilt from outside. */
function mainLoad(
  launch: Launch,
  from: number,
  to: number,
): Omit<
  QuitResult,
  | "kind"
  | "windows"
  | "exitMs"
  | "fullMs"
  | "stepsMissed"
  | "stepsTotal"
  | "missed"
  | "busySeconds"
  | "mainCpuPerSecond"
  | "mainCpuSeconds"
  | "holdCpuPerSecond"
  | "invariantBroken"
> {
  const records = stampedRecords(launch.state).sort((a, b) => a.wall - b.wall);
  const inside = records.filter((rec) => rec.wall >= from && rec.wall <= to);
  const seconds = (to - from) / 1000;
  const perSecond = new Map<number, number>();
  for (const rec of inside)
    perSecond.set(
      Math.floor(rec.wall / 1000),
      (perSecond.get(Math.floor(rec.wall / 1000)) ?? 0) + 1,
    );
  // Each record main writes or receives goes through checkRecord, which calls readServerRecords
  // first; server records do not.
  const serverIn = inside.filter((rec) => rec.process === "server").length;
  const callsPerSecond = TIMER_CALLS_PER_S + (inside.length - serverIn) / seconds;
  // The early-return path of readServerRecords: open, fstat, size <= offset, close.
  const server = join(latestBoot(launch.state), "server.jsonl");
  const t0 = performance.now();
  for (let trial = 0; trial < CALL_TRIALS; trial++) {
    const fd = openSync(server, "r");
    fstatSync(fd);
    closeSync(fd);
  }
  const callUs = ((performance.now() - t0) * 1000) / CALL_TRIALS;
  // Parse and `see` over the run's own records, server's alone and all, in wall order.
  const checker = createChecker();
  let serverUs = 0;
  let serverCount = 0;
  let allUs = 0;
  for (const rec of records) {
    const start = performance.now();
    const parsed = JSON.parse(rec.line) as CheckedRecord;
    checker.see(parsed);
    const us = (performance.now() - start) * 1000;
    allUs += us;
    if (rec.process === "server") {
      serverUs += us;
      serverCount++;
    }
  }
  const serverRecordUs = serverCount ? serverUs / serverCount : 0;
  const seeUsAll = records.length ? allUs / records.length : 0;
  return {
    recordsChecked: inside.length,
    serverRecords: serverIn,
    recordsPerSecond: inside.length / seconds,
    peakRecordsPerSecond: Math.max(0, ...perSecond.values()),
    callUs,
    serverRecordUs,
    seeUsAll,
    readServerMsPerSecond: (callsPerSecond * callUs + (serverIn / seconds) * serverRecordUs) / 1000,
    checkerMsPerSecond: ((inside.length / seconds) * seeUsAll) / 1000,
  };
}

export async function quitRun(count: number): Promise<QuitResult> {
  const launch = launchArgs();
  const net = new Network();
  const steps = new Steps();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let result: QuitResult | null = null;
  try {
    const wins = await openWindows(app, count, net, steps);
    const api = daemonAt(new URL(wins[0].page.url()).origin);
    await makeSessions(api, wins);
    const sampler = new CpuSampler(app.process().pid as number);
    const busyFrom = Date.now();
    sampler.start();
    await Promise.all(
      wins.map((host) => startStreams(host.page, api, steps, host.sessions, `w${host.no} `)),
    );
    const spaces = await Promise.all(
      wins.map(
        async (host) =>
          (
            await host.page.evaluate<{ workspacePath: string | null } | null>(
              "(function () { var c = window.__vm.get(1); return c ? { workspacePath: c.snapshot().workspacePath } : null; })()",
            )
          )?.workspacePath ?? "",
      ),
    );
    await Promise.all(
      wins.map((host, index) =>
        exercise(host.ctx, {
          root: spaces[index],
          session: host.sessions[0],
          pane: 1,
          label: `w${host.no}`,
        }),
      ),
    );
    const last = wins[wins.length - 1];
    await extraSession(last.page, steps, last.extra as string, PANES + 1, `w${last.no} `);
    // A pane with the editor open again, as a person leaves a window, so the quit meets its watch
    // stream.
    await Promise.all(
      wins.map(async (host) => {
        await clickPane(host.page, 1).catch(() => undefined);
        await setEditor(host.page, true, 5_000).catch(() => undefined);
      }),
    );
    // The load stays up for HOLD_MS (streams still ticking, editors open), so main's rates are read
    // over more than the setup.
    const holdFrom = Date.now();
    await sleep(HOLD_MS);
    const busyTo = Date.now();
    sampler.stop();
    const cpu = sampler.rate();
    const hold = sampler.rate(holdFrom);

    const exited = new Promise<void>((resolve) => app.process().once("exit", () => resolve()));
    const started = Date.now();
    await app.evaluate(({ app: electronApp }) => {
      electronApp.quit();
    });
    await exited;
    const exitMs = Date.now() - started;
    for (let tick = 0; tick < 100 && backendPids(launch.state).length > 0; tick++) await sleep(100);
    const fullMs = Date.now() - started;

    const boot = latestBoot(launch.state);
    let broken = 0;
    forEachJsonlLine(join(boot, "main.jsonl"), (line) => {
      if (line.includes(`"${String(Signal.INVARIANT_BROKEN)}"`)) broken++;
    });
    result = {
      kind: `quit-${count}w`,
      windows: count,
      exitMs,
      fullMs,
      stepsMissed: steps.verdicts.filter((v) => !v.ok).length,
      stepsTotal: steps.verdicts.length,
      missed: steps.verdicts.filter((v) => !v.ok).map((v) => ({ name: v.name, why: v.why })),
      busySeconds: cpu.seconds,
      mainCpuPerSecond: cpu.cpuPerSecond,
      mainCpuSeconds: cpu.cpuSeconds,
      holdCpuPerSecond: hold.cpuPerSecond,
      ...mainLoad(launch, busyFrom, busyTo),
      invariantBroken: broken,
    };
  } finally {
    await app.close().catch(() => undefined);
    // The result is printed before cleanup: cleanup exits 1 when the launch broke a rule of the
    // vocabulary.
    if (result) console.log(RESULT_PREFIX + JSON.stringify(result));
    launch.cleanup({ keep: false });
  }
  return result;
}
