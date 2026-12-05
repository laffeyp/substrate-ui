// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The drivers the connection-load gates share (connection-architecture refactor, stage 1): card 657's
// harness/shakeout/connection_budget.ts (one window) and card 664's harness/shakeout/four_windows_load.ts
// (several windows). Moved out of connection_budget.ts without change to what they do; each now takes the
// window it acts on, and the bookkeeping (what the network did, which steps held) is an object the gate owns,
// so a gate with four windows keeps one record of all of them.
//
// What it drives, per window: session panes whose turns stream (STREAM_COMMAND prints a line every 0.2 s for
// five minutes), the editor in one pane on a workspace of its own, and in that editor what a person does: list
// the tree, open a file, type and save it, open and scroll a 100,000-line file, read a lines page and a bytes
// page of large files, let the file watch fire, and search the workspace.
//
// How it reads the network: Playwright's request, response, finished and failed events for the window. They
// fire in the renderer, before Chromium's per-origin queue, so a request held in the queue is a request with no
// response.

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication, Page, Request } from "playwright";
import { PaneDrawnConnection } from "../../../web/vm/signals.gen";
import { backendPids } from "./procs";
import { bigWorkspace } from "./multipane";
import { scratchDir } from "./scratch";
import type { Launch } from "./electron";

export const READ_BOUND = 5_000;
export const WATCH_BOUND = 2_000;
export const REPLY_BOUND = 10_000;
export const ATTACH_BOUND = 10_000;
export const QUIT_BOUND = 3_000;
export const POLL_MS = 50;
export const STREAM_LINES = 1_500;
// One line every 0.2 s for 5 minutes: the turn is still running when the last step ends.
export const STREAM_COMMAND = `i=0; while [ $i -lt ${STREAM_LINES} ]; do i=$((i+1)); echo "budget tick $i abcdefghijklmnopqrstuvwxyz"; sleep 0.2; done`;
export const BIG_TEXT_LINES = 100_000;
export const BIG_BIN_BYTES = 3 * 1024 * 1024;
export const BIG_TEXT_LAST = `line ${String(BIG_TEXT_LINES).padStart(7, "0")}`;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// ── what the network did ──────────────────────────────────────────────────────────────────────────

/** One request a window made. `streamsInWindow` and `streamsTotal` are the streams open when it was sent. */
export interface Tracked {
  win: number; method: string; path: string; type: string; t0: number;
  tResponse: number | null; tEnd: number | null; streamsInWindow: number; streamsTotal: number;
}

const isStream = (entry: Tracked) => entry.type === "eventsource";

export class Network {
  readonly tracked: Tracked[] = [];
  readonly peakByWindow = new Map<number, number>();
  peakTotal = 0;
  private readonly closed = new Set<number>();

  /** Streams that have answered and not ended, in one window or in all windows still open. */
  streamsOpen(win?: number): Tracked[] {
    return this.tracked.filter((entry) => isStream(entry) && entry.tResponse !== null && entry.tEnd === null
      && !this.closed.has(entry.win) && (win === undefined || entry.win === win));
  }

  /** Requests sent with no response yet, in one window or in all windows still open. */
  pendingNow(win?: number): Tracked[] {
    return this.tracked.filter((entry) => entry.tResponse === null && entry.tEnd === null
      && !this.closed.has(entry.win) && (win === undefined || entry.win === win));
  }

  /** A closed window's page takes its requests with it, with no event; its entries leave the open counts. */
  markClosed(win: number): void { this.closed.add(win); }

  watch(page: Page, origin: string, win: number): void {
    const byRequest = new Map<Request, Tracked>();
    page.on("request", (request) => {
      const url = request.url();
      if (!url.startsWith(`${origin}/api/`)) return;
      const entry: Tracked = {
        win, method: request.method(), path: url.slice(origin.length), type: request.resourceType(), t0: Date.now(),
        tResponse: null, tEnd: null, streamsInWindow: this.streamsOpen(win).length, streamsTotal: this.streamsOpen().length,
      };
      byRequest.set(request, entry);
      this.tracked.push(entry);
    });
    page.on("response", (response) => {
      const entry = byRequest.get(response.request());
      if (!entry) return;
      entry.tResponse = Date.now();
      this.peakTotal = Math.max(this.peakTotal, this.streamsOpen().length);
      this.peakByWindow.set(win, Math.max(this.peakByWindow.get(win) ?? 0, this.streamsOpen(win).length));
    });
    const ended = (request: Request) => {
      const entry = byRequest.get(request);
      if (entry && entry.tEnd === null) entry.tEnd = Date.now();
    };
    page.on("requestfinished", ended);
    page.on("requestfailed", ended);
  }
}

/** Chromium's connections to the daemon, read from the operating system: the client ends of established
 *  TCP connections to `port`, minus the gate's own process (its POST /turn calls hold connections too). */
export function chromiumConnections(port: string): number {
  const out = spawnSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:ESTABLISHED", "-Fpn"], { encoding: "utf8" }).stdout || "";
  let pid = 0;
  let count = 0;
  for (const line of out.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && line.endsWith(`->127.0.0.1:${port}`) && pid !== process.pid) count++;
  }
  return count;
}

// ── steps and their verdicts ──────────────────────────────────────────────────────────────────────

export interface Verdict { name: string; bound: number; ms: number; ok: boolean; why: string; streams: string }

export class Steps {
  readonly verdicts: Verdict[] = [];
  /** `probe`: a line recorded at the start of each step (a gate that reports the streams open then). */
  constructor(private readonly probe: () => string = () => "") {}

  /** One named step with a bound. Returns whether it held; a miss is recorded, never thrown, so the steps
   *  that do not depend on it still run and the report holds every miss. */
  async step(name: string, bound: number, fn: () => Promise<void>): Promise<boolean> {
    const started = Date.now();
    const streams = this.probe();
    try {
      await fn();
      this.verdicts.push({ name, bound, ms: Date.now() - started, ok: true, why: "", streams });
      return true;
    } catch (err) {
      this.verdicts.push({ name, bound, ms: Date.now() - started, ok: false, why: (err as Error).message.split("\n")[0], streams });
      return false;
    }
  }
}

/** Polls `read` every 50 ms until `ok` holds or `bound` ms pass; throws naming what was last read. */
export async function until<T>(what: string, bound: number, read: () => Promise<T>, ok: (value: T) => boolean): Promise<T> {
  const deadline = Date.now() + bound;
  let value = await read();
  while (!ok(value)) {
    if (Date.now() >= deadline) throw new Error(`${what}; last read ${JSON.stringify(value)?.slice(0, 160)}`);
    await sleep(POLL_MS);
    value = await read();
  }
  return value;
}

// ── reading and driving a window ──────────────────────────────────────────────────────────────────

export interface PaneState { sessionId: string | null; connection: string; parkReason: string | null; workspacePath: string | null; envelopes: number }

export const paneState = (win: Page, pane: number) => win.evaluate<PaneState | null>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return null;
  var s = c.snapshot();
  return { sessionId: s.sessionId, connection: s.connection, parkReason: s.parkReason, workspacePath: s.workspacePath, envelopes: s.rawEnvelopes.length };
})()`);

/** Starts the attach and returns: the controller's own requests may queue, so the page's promise is not awaited. */
export async function startAttach(win: Page, pane: number, sessionId: string): Promise<void> {
  await win.evaluate(`(function () {
    var vm = window.__vm;
    var c = vm.get(${pane}) || vm.spawn(${pane});
    c.attachExisting(${JSON.stringify(sessionId)});
    return null;
  })()`);
}

export const paneCount = (win: Page) => win.evaluate<number>("document.querySelectorAll('[data-pane]').length");

export async function splitPane(win: Page, count: number): Promise<void> {
  await win.keyboard.press(count % 2 === 0 ? "Meta+d" : "Meta+Shift+d");
  await until(`${count} panes drawn`, 10_000, () => paneCount(win), (shown) => shown === count);
}

export async function focusPane(win: Page, pane: number): Promise<void> {
  const box = await win.locator(`[data-pane="${pane}"]`).first().boundingBox();
  if (!box) throw new Error(`pane ${pane} has no box`);
  await win.mouse.click(box.x + Math.min(40, box.width / 2), box.y + Math.min(80, box.height / 2));
}

const editorShown = (win: Page) => win.evaluate<boolean>("Array.from(document.querySelectorAll('[data-editor-view]')).some(function (e) { return e.offsetParent !== null; })");

export async function setEditor(win: Page, on: boolean, bound: number): Promise<void> {
  if ((await editorShown(win)) === on) return;
  await win.keyboard.press("Meta+Shift+E");
  await until(`the editor ${on ? "shown" : "hidden"}`, bound, () => editorShown(win), (shown) => shown === on);
}

const treeRows = (win: Page) => win.evaluate<string[]>("Array.from(document.querySelectorAll('[data-tree-row]')).filter(function (e) { return e.offsetParent !== null; }).map(function (e) { return e.getAttribute('data-tree-row'); })");
const codeText = (win: Page) => win.evaluate<string>("(function () { var h = document.querySelector('[data-editor-code]'); var r = h && h.shadowRoot; var c = r && r.querySelector('.cm-content'); return c ? c.textContent : ''; })()");
const activeTab = (win: Page) => win.evaluate<string | null>("(function () { var t = document.querySelector('[data-editor-tab][data-active=\"1\"]'); return t ? t.getAttribute('data-editor-tab') : null; })()");
const searchRows = (win: Page) => win.evaluate<number>("document.querySelectorAll('[data-search-line]').length");

async function openTabNamed(win: Page, rel: string, shows: string): Promise<void> {
  await until(`the tree row ${rel}`, READ_BOUND, () => treeRows(win), (rows) => rows.includes(rel));
  await win.locator(`[data-tree-row="${rel}"]`).first().click();
  await until(`${rel} active with its text`, READ_BOUND, async () => ({ tab: await activeTab(win), shown: (await codeText(win)).includes(shows) }), (read) => read.tab === rel && read.shown);
}

interface Answer { status?: number; error?: string }

/** A request the page fires itself, as the lines and bytes views do; the answer is read by polling, so a
 *  request held in the queue is a miss at the bound and stays in the pending list. */
async function pageRequest(win: Page, key: string, url: string): Promise<void> {
  await win.evaluate(`(function () {
    window.__budget = window.__budget || {};
    window.__budget[${JSON.stringify(key)}] = null;
    fetch(${JSON.stringify(url)}).then(
      function (r) { window.__budget[${JSON.stringify(key)}] = { status: r.status }; },
      function (e) { window.__budget[${JSON.stringify(key)}] = { error: String(e) }; });
    return null;
  })()`);
  const path = url.split("?")[0];
  const got = await until(`${path} answered`, READ_BOUND, () => win.evaluate<Answer | null>(`window.__budget[${JSON.stringify(key)}]`), (answer) => answer !== null);
  if (got?.status !== 200) throw new Error(`${path} answered ${JSON.stringify(got)}`);
}

// ── what a person does in one pane's editor ───────────────────────────────────────────────────────

export interface Workspace { root: string; session: string; pane: number; label: string }

/** What one window's editor run needs: the page, the bookkeeping, how a save reaches this window, and
 *  (optional) a screenshot taken when the search has settled, with the editor still open. */
export interface Ctx { win: Page; net: Network; steps: Steps; save: () => Promise<void>; shot?: () => Promise<void> }

const at = (ws: Workspace, what: string) => `${ws.label} ${what}`;

async function typeAndSave(ctx: Ctx, ws: Workspace): Promise<void> {
  const typed = `budget-${ws.label.replace(/ /g, "-")}-needle `;
  await ctx.win.locator("[data-editor-code]").first().click();
  await ctx.win.keyboard.press("Meta+ArrowUp");
  await ctx.win.keyboard.type(typed);
  await ctx.save();
  await until("save_me.txt on disk", READ_BOUND, () => Promise.resolve(readFileSync(join(ws.root, "save_me.txt"), "utf8")), (text) => text.startsWith(typed));
}

async function scrollToEnd(win: Page): Promise<void> {
  await win.locator("[data-editor-code]").first().click();
  await win.keyboard.press("Meta+ArrowDown");
  await until("the last line", READ_BOUND, () => codeText(win), (text) => text.includes(BIG_TEXT_LAST));
}

async function exerciseFiles(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const shown = await steps.step(at(ws, "open save_me.txt"), READ_BOUND, () => openTabNamed(win, "save_me.txt", "save me"));
  if (shown) await steps.step(at(ws, "type and save lands on disk"), READ_BOUND, () => typeAndSave(ctx, ws));
  const big = await steps.step(at(ws, `open big.txt (${BIG_TEXT_LINES} lines)`), READ_BOUND, () => openTabNamed(win, "big.txt", "line 0000001"));
  if (big) await steps.step(at(ws, "scroll big.txt to its end"), READ_BOUND, () => scrollToEnd(win));
}

async function exerciseSliceReads(ctx: Ctx, ws: Workspace): Promise<void> {
  const base = `/api/session/${encodeURIComponent(ws.session)}`;
  await ctx.steps.step(at(ws, "lines read of big.txt"), READ_BOUND, () => pageRequest(ctx.win, `${ws.label}-lines`, `${base}/lines?path=big.txt&from=${BIG_TEXT_LINES - 1000}&count=1000`));
  await ctx.steps.step(at(ws, "bytes read of big.bin"), READ_BOUND, () => pageRequest(ctx.win, `${ws.label}-bytes`, `${base}/bytes?path=big.bin&offset=${BIG_BIN_BYTES - 262_144}&length=262144`));
}

async function exerciseWatch(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, net, steps } = ctx;
  const watchPath = `/api/session/${encodeURIComponent(ws.session)}/files/watch`;
  const watching = await steps.step(at(ws, "the watch stream opens"), READ_BOUND, async () => {
    await until("the files/watch response", READ_BOUND, () => Promise.resolve(net.tracked.filter((entry) => entry.path.startsWith(watchPath) && entry.tResponse !== null && entry.tEnd === null).length), (open) => open > 0);
    await sleep(800);
  });
  if (!watching) return;
  const name = `watch_${ws.label.replace(/ /g, "_")}.txt`;
  await steps.step(at(ws, "a file written on disk shows in the tree"), WATCH_BOUND, async () => {
    writeFileSync(join(ws.root, name), "written by the gate\n");
    await until(`the tree row ${name}`, WATCH_BOUND, () => treeRows(win), (rows) => rows.includes(name));
  });
}

async function exerciseSearch(win: Page): Promise<void> {
  await win.keyboard.press("Meta+Shift+f");
  const box = win.locator('[data-search-input="query"]').first();
  await box.waitFor({ state: "visible", timeout: READ_BOUND });
  await box.fill("save me");
  await until("a search row", READ_BOUND, () => searchRows(win), (rows) => rows > 0);
}

/** Opens the editor in `ws.pane` and does there what a person does; leaves the editor again. */
export async function exercise(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  if (!await steps.step(at(ws, "focus the pane"), READ_BOUND, () => focusPane(win, ws.pane))) return;
  if (!await steps.step(at(ws, "open the editor"), READ_BOUND, () => setEditor(win, true, READ_BOUND))) return;
  const listed = await steps.step(at(ws, "tree lists the workspace"), READ_BOUND, async () => { await until("a tree row", READ_BOUND, () => treeRows(win), (rows) => rows.length > 0); });
  if (listed) await exerciseFiles(ctx, ws);
  await exerciseSliceReads(ctx, ws);
  if (listed) await exerciseWatch(ctx, ws);
  await steps.step(at(ws, "search settles"), READ_BOUND, () => exerciseSearch(win));
  await ctx.shot?.();
  await steps.step(at(ws, "leave the editor"), READ_BOUND, () => setEditor(win, false, READ_BOUND));
}

// ── workspaces, sessions, streaming panes ─────────────────────────────────────────────────────────

/** A workspace with the files `exercise` reads: a 100,000-line text file, a 3 MiB binary and a file to save. */
export function editorWorkspace(tag: string): string {
  const { root } = bigWorkspace(tag);
  writeFileSync(join(root, "save_me.txt"), "save me, first line\nsecond line\n");
  writeFileSync(join(root, "big.txt"), Array.from({ length: BIG_TEXT_LINES }, (_, index) => `line ${String(index + 1).padStart(7, "0")} of the budget gate's large file, padded to a useful width\n`).join(""));
  const bin = Buffer.alloc(BIG_BIN_BYTES);
  for (let index = 1; index < bin.length; index++) bin[index] = index % 251;
  writeFileSync(join(root, "big.bin"), bin);
  return root;
}

export function smallWorkspace(tag: string): string {
  const root = scratchDir(`budget-${tag}-`);
  writeFileSync(join(root, "note.txt"), "a workspace for a streaming pane\n");
  return root;
}

export interface Session { origin: string; post(path: string, body: unknown): Promise<Record<string, unknown>> }

export function sessionApi(origin: string): Session {
  return {
    origin,
    async post(path, body) {
      const response = await fetch(origin + path, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error(`POST ${path}: HTTP ${response.status} ${await response.text()}`);
      return await response.json() as Record<string, unknown>;
    },
  };
}

export async function createSession(api: Session, name: string, workspace: string, streaming: boolean): Promise<string> {
  const made = await api.post("/api/session", {
    driver: "deterministic", name, workspace, make_repository: false,
    ...(streaming ? { driver_params: { script: [["bash", [STREAM_COMMAND]]] } } : {}),
  });
  return made.session_id as string;
}

/** The session panes of one window, one stream each, then every session's turn running. `prefix` names the
 *  window in the steps ("w2 "); empty for a gate with one window. */
export async function startStreams(win: Page, api: Session, steps: Steps, sessions: string[], prefix: string): Promise<void> {
  for (let pane = 1; pane <= sessions.length; pane++) {
    if (pane > 1) await splitPane(win, pane);
    await startAttach(win, pane, sessions[pane - 1]);
    await steps.step(`${prefix}pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} connected`, ATTACH_BOUND, () => paneState(win, pane), (state) => state?.sessionId === sessions[pane - 1] && state.connection === String(PaneDrawnConnection.CONNECTED));
    });
  }
  const before = await Promise.all(sessions.map((_, index) => paneState(win, index + 1)));
  // POST /turn answers when the turn parks, which is after the five minutes the script runs: not awaited.
  for (const id of sessions) void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  for (let pane = 1; pane <= sessions.length; pane++) {
    await steps.step(`${prefix}pane ${pane} receives its streaming turn`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} envelopes grow`, ATTACH_BOUND, () => paneState(win, pane), (state) => (state?.envelopes ?? 0) >= (before[pane - 1]?.envelopes ?? 0) + 5);
    });
  }
}

/** One more session in a new pane, `pane` of the window, takes a turn; its reply must stream in. */
export async function extraSession(win: Page, steps: Steps, session: string, pane: number, prefix: string): Promise<void> {
  await steps.step(`${prefix}the extra session's pane opens`, READ_BOUND, async () => {
    await splitPane(win, pane);
    await startAttach(win, pane, session);
    await until("the extra pane bound", READ_BOUND, () => paneState(win, pane), (state) => state?.sessionId === session);
  });
  await steps.step(`${prefix}the extra session's reply streams in`, REPLY_BOUND, async () => {
    const bar = win.locator(`[data-pane="${pane}"] textarea[data-input-bar]`).first();
    await bar.waitFor({ state: "visible", timeout: REPLY_BOUND });
    await bar.fill("hello");
    await win.keyboard.press("Enter");
    await until("the reply parked", REPLY_BOUND, () => paneState(win, pane), (state) => !!state?.parkReason);
  });
}

/** ⌘Q as the app's own quit, timed to its process's exit and its backend's. */
export async function quit(app: ElectronApplication, launch: Launch, steps: Steps, bound: number, who: string): Promise<void> {
  const gone = new Promise<void>((resolve) => app.process().once("exit", () => resolve()));
  const started = Date.now();
  await app.evaluate(({ app: electronApp }) => { electronApp.quit(); });
  await gone;
  for (let tick = 0; tick < 100 && backendPids(launch.state).length > 0; tick++) await sleep(100);
  const ms = Date.now() - started;
  console.log(`${who}: quit took ${ms} ms (bound ${bound} ms)`);
  steps.verdicts.push({ name: "quit", bound, ms, ok: ms <= bound, why: `the quit took ${ms} ms`, streams: "" });
}
