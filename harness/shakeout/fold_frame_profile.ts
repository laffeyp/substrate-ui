// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One frame of a long session's fold, profiled (sprint 723). The controller folds a live stream a
// frame at a time (`RunController.drainBatch`, web/controller/run_controller.ts); this tool opens
// the long session's record in pane 1 (the record harness/shakeout/drawing_thread_free.ts builds
// and keeps, DRAWFREE_RECORD=<folder>), waits for the whole record to be folded, then feeds
// PROFILE_FRAMES frames of FRAME_CHUNKS live envelopes (a tool call, its streaming chunks, its
// result and a reply) one frame at a time under Chromium's CPU profiler (the Profiler domain over
// Playwright's CDP session). The pane is the focused, drawn one, so a frame includes the listeners
// and the transcript's React render and commit, which the tool waits for (an animation frame, then
// a macrotask). It prints each frame's time from the first envelope's arrival to that draw, and the
// profile's functions by self time and by time on the stack.
//
// Sprint 724: PROFILE_VIEW=<view> opens one of the views that read the focused pane's whole record
// before the frames run, so a frame includes that view's listeners and render (the views are named
// in library/long_pane_views.ts). No PROFILE_VIEW is card 723's profile, the transcript alone.
//
// PROFILE_COLLECT=1 collects garbage before the frames and prints the heap before and after. After
// the frames the tool prints the browser's own account of them (layouts, style recalculations,
// script and task time, heap).
//
// The profile names functions only in an unminified bundle: `npx vite build --minify false` first.
// Exit 0 prints the report; 2 means it could not run. SHAKEOUT_APP=<Substrate.app> is not used; the
// app runs from source. It reads no setting from the user's folders: the launch's state is a
// scratch folder holding a copy of the record's `sessions/`.

import { cpSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type Page } from "playwright";
import { forEachJsonlLine } from "../library/trace_reading";
import { launchArgs } from "../library/launch";
import { waitForApp, waitForExpression } from "../library/window_reading";
import { openView, VIEWS, type View } from "../library/long_pane_views";

const FRAMES = Number(process.env.PROFILE_FRAMES ?? 40);
const CHUNKS = Number(process.env.FRAME_CHUNKS ?? 50);
const TOP = Number(process.env.PROFILE_TOP ?? 28);
const FOLD_BUDGET_MS = 300_000;
const VIEW = process.env.PROFILE_VIEW ?? "none";

interface Node {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
}
interface CpuProfile {
  nodes: Node[];
  startTime: number;
  endTime: number;
  samples: number[];
  timeDeltas: number[];
}

/** The record's session id and envelope count, read from its hot segment. */
function describeRecord(dir: string): { sessionId: string; envelopes: number } {
  const sessions = join(dir, "sessions");
  const id = readdirSync(sessions).find((d) => d.startsWith("s_")) as string;
  const record = join(sessions, id, "record");
  const manifest = JSON.parse(readFileSync(join(record, "manifest.json"), "utf8")) as {
    hot_segment: string;
  };
  let lastSeq = -1;
  forEachJsonlLine(join(record, manifest.hot_segment), (line) => {
    const env = JSON.parse(line) as { seq?: number };
    if (typeof env.seq === "number" && env.seq > lastSeq) lastSeq = env.seq;
  });
  return { sessionId: id, envelopes: lastSeq + 1 };
}

// The page's side. A frame: queue the envelopes as the stream delivers them, let the controller's
// own frame drain them, then wait for the animation frame and the macrotask after it, which is when
// the drawing thread is free again.
const FRAME_DRIVER = `(function () {
  var c = window.__vm.get(1);
  var raw = c.snapshot().rawEnvelopes;
  var P = window.__prof = { seq: raw[raw.length - 1].seq + 1000000, n: 0, ms: [], size: raw.length, sid: c.snapshot().sessionId };
  window.__oneFrame = function (chunks) {
    var call = "prof" + (P.n++);
    var t0 = performance.now();
    function push(kind, payload) { c.handleEnvelope(P.sid, { seq: P.seq++, kind: kind, payload: payload, t: 1 }); }
    push("ToolCall", { tool: "bash", call_id: call, args: ["echo"], step: 1 });
    for (var i = 0; i < chunks; i++) push("ToolProgress", { call_id: call, chunk: "profile line " + i + "\\n" });
    push("ToolResult", { tool: "bash", call_id: call, ok: true, output: "done", step: 1 });
    push("ModelReply", { text: "reply " + P.n });
    return new Promise(function (resolve) {
      requestAnimationFrame(function () {
        var ch = new MessageChannel();
        ch.port1.onmessage = function () { P.ms.push(performance.now() - t0); ch.port1.close(); resolve(c.snapshot().rawEnvelopes.length); };
        ch.port2.postMessage(0);
      });
    });
  };
  return raw.length;
})()`;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const fmt = (value: number): string => String(Math.round(value * 100) / 100);
const nearest = (sorted: number[], q: number): number =>
  sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];

const nameOf = (node: Node): string => {
  const f = node.callFrame;
  const where = f.url ? `${f.url.split("/").pop()}:${f.lineNumber + 1}` : "native";
  return `${f.functionName || "(anonymous)"} ${where}`;
};

/** The functions on the stack of a sample, innermost first, each once. */
function stackOf(leaf: Node, byId: Map<number, Node>, parent: Map<number, number>): string[] {
  const seen = new Set<string>();
  for (let id: number | undefined = leaf.id; id !== undefined; id = parent.get(id))
    seen.add(nameOf(byId.get(id) as Node));
  return [...seen];
}

/** Self time per function, and time on the stack per function (a function counted once per sample),
 * in microseconds. */
function summarize(profile: CpuProfile): {
  self: Map<string, number>;
  stack: Map<string, number>;
  total: number;
} {
  const byId = new Map<number, Node>();
  const parent = new Map<number, number>();
  for (const node of profile.nodes) {
    byId.set(node.id, node);
    for (const child of node.children ?? []) parent.set(child, node.id);
  }
  const self = new Map<string, number>();
  const stack = new Map<string, number>();
  let total = 0;
  profile.samples.forEach((id, i) => {
    const leaf = byId.get(id);
    if (!leaf || leaf.callFrame.functionName === "(idle)") return;
    const us = profile.timeDeltas[i] ?? 0;
    total += us;
    self.set(nameOf(leaf), (self.get(nameOf(leaf)) ?? 0) + us);
    for (const key of stackOf(leaf, byId, parent)) stack.set(key, (stack.get(key) ?? 0) + us);
  });
  return { self, stack, total };
}

function table(title: string, map: Map<string, number>, frames: number): void {
  const rows = [...map.entries()]
    .filter(([key]) => !key.startsWith("(program)") && !key.startsWith("(root)"))
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP);
  console.log(title);
  for (const [key, us] of rows)
    console.log(`  ${fmt(us / 1000 / frames).padStart(8)} ms/frame  ${key}`);
}

/** Opens the view the run profiles (none: the transcript alone), and with PROFILE_COLLECT collects
 * garbage and prints the heap the page keeps. */
async function prepare(win: Page): Promise<void> {
  if (VIEW !== "none" && !VIEWS.includes(VIEW as View))
    throw new Error(`PROFILE_VIEW ${VIEW} is none or one of ${VIEWS.join(", ")}`);
  if (VIEW !== "none") {
    const shownAt = Date.now();
    await openView(win, VIEW as View);
    console.log(
      `fold_frame_profile: view ${VIEW} drawn ${fmt((Date.now() - shownAt) / 1000)} s after it was asked for`,
    );
    await sleep(3000);
  }
  console.log(
    `fold_frame_profile: the page holds ${await win.evaluate<number>("document.getElementsByTagName('*').length")} elements`,
  );
  if (!process.env.PROFILE_COLLECT) return;
  // The heap the page keeps once garbage is collected: a page that keeps what it should not (sprint
  // 724: detached rows) shows here.
  const session = await win.context().newCDPSession(win);
  const heap = async (): Promise<number> =>
    (await session.send("Runtime.getHeapUsage")).usedSize / 1048576;
  const before = await heap();
  await session.send("HeapProfiler.collectGarbage");
  console.log(
    `fold_frame_profile: heap ${fmt(before)} MB before a collection, ${fmt(await heap())} MB after`,
  );
}

async function main(): Promise<void> {
  const reuse = process.env.DRAWFREE_RECORD;
  if (!reuse) {
    console.error(
      "fold_frame_profile: DRAWFREE_RECORD=<a record folder drawing_thread_free kept> is required",
    );
    process.exit(2);
  }
  const rec = describeRecord(reuse);
  console.log(
    `fold_frame_profile: record ${rec.envelopes} envelopes (${rec.sessionId}); ${FRAMES} frames of ${CHUNKS + 3} envelopes`,
  );
  const launch = launchArgs({ plantsBreaks: true });
  cpSync(join(reuse, "sessions"), join(launch.state, "sessions"), { recursive: true });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    const win: Page = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setContentSize(1512, 945);
    });
    const t0 = Date.now();
    await win.evaluate(
      `(function () { var vm = window.__vm; return (vm.get(1) || vm.spawn(1)).attachExisting(${JSON.stringify(rec.sessionId)}); })()`,
    );
    await waitForExpression(
      win,
      `window.__vm.get(1).snapshot().rawEnvelopes.length >= ${rec.envelopes}`,
      { timeout: FOLD_BUDGET_MS, polling: 100 },
    );
    console.log(`fold_frame_profile: the record folded in ${fmt((Date.now() - t0) / 1000)} s`);
    await sleep(3000);
    await prepare(win);
    const size = await win.evaluate<number>(FRAME_DRIVER);
    // Warm the frame path (the first frames compile code), then profile.
    for (let i = 0; i < 5; i++) await win.evaluate(`window.__oneFrame(${CHUNKS})`);
    await win.evaluate("window.__prof.ms.length = 0; null");
    const cdp = await win.context().newCDPSession(win);
    await cdp.send("Performance.enable");
    const metricsOf = async (): Promise<Record<string, number>> =>
      Object.fromEntries(
        (await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]),
      );
    const m0 = await metricsOf();
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 100 });
    await cdp.send("Profiler.start");
    for (let i = 0; i < FRAMES; i++) {
      await win.evaluate(`window.__oneFrame(${CHUNKS})`);
      await sleep(40);
    }
    const { profile } = (await cdp.send("Profiler.stop")) as { profile: CpuProfile };
    await cdp.send("Profiler.disable");
    const m1 = await metricsOf();
    const d = (name: string): string =>
      fmt(((m1[name] ?? 0) - (m0[name] ?? 0)) * (name.endsWith("Duration") ? 1000 : 1));
    console.log(
      `fold_frame_profile: browser work over the frames: layouts ${d("LayoutCount")} (${d("LayoutDuration")} ms), style recalcs ${d("RecalcStyleCount")} (${d("RecalcStyleDuration")} ms), script ${d("ScriptDuration")} ms, tasks ${d("TaskDuration")} ms, heap ${fmt((m1.JSHeapUsedSize ?? 0) / 1048576)} MB`,
    );
    const ms = await win.evaluate<number[]>("window.__prof.ms");
    const sorted = [...ms].sort((a, b) => a - b);
    console.log(
      `fold_frame_profile: frame at ${size} envelopes folded: n=${ms.length} p50 ${fmt(nearest(sorted, 0.5))} p90 ${fmt(nearest(sorted, 0.9))} max ${fmt(sorted[sorted.length - 1])} ms (first envelope queued to the draw after the animation frame)`,
    );
    const { self, stack, total } = summarize(profile);
    console.log(
      `fold_frame_profile: profile ${fmt(total / 1000)} ms of samples over ${ms.length} frames (${fmt(total / 1000 / ms.length)} ms/frame, idle excluded)`,
    );
    table("fold_frame_profile: by self time", self, ms.length);
    table("fold_frame_profile: by time on the stack", stack, ms.length);
    const saved = join(
      __dirname,
      "..",
      "..",
      "runs",
      "packaged",
      "sprint-724",
      `frame-${size}${VIEW === "none" ? "" : `-${VIEW}`}-${new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "")}.cpuprofile`,
    );
    writeFileSync(saved, JSON.stringify(profile));
    console.log(`fold_frame_profile: profile saved at ${saved}`);
    code = 0;
  } catch (err) {
    console.error(`fold_frame_profile: could not run: ${(err as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
