// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The connection-budget gate (sprint 657; connection-architecture refactor, stage 1). The problem the
// refactor exists for: Chromium allows six connections per origin to one HTTP/1.x server, a session pane's
// record stream and an editor's watch streams each hold one for as long as they are open, so once six are
// held every other request the window makes (an editor read, a search, a save) queues behind them and never
// reaches the daemon. process/planning/2026-11-30-connection-architecture/repro/repro_budget.cjs measures that
// in a bare Chromium; this gate measures it in the Electron shell, from source, with the deterministic driver.
//
// What it drives: BUDGET_PANES (default 6) session panes, each on its own session whose turn runs a bash
// that prints a line every 0.2 s for 5 minutes (the shape harness/fixtures/golden_master builds); the editor
// in two of those panes, on two workspaces, and in each what a person does: list the tree, open a file, type
// and save it, open and scroll a 100,000-line file, read a lines page and a bytes page of large files, let the
// file watch fire, and search the workspace; then one more session, in a new pane, takes a turn. Each step has
// a bound and a name: tree, file and search reads 5 s; the save on disk 5 s; a watch change in the tree 2 s;
// the extra session's reply 10 s; the quit 3 s (the design review puts the baseline near 1 s).
//
// How it reads the network: Playwright's request, response, finished and failed events for the window. They
// fire in the renderer, before Chromium's per-origin queue, so a request held in the queue is a request with
// no response. A failed run names the requests still without a response, with their age, and the streams open.
// A step that fails with no request pending is a different failure: exit 2. The budget's failure is exit 1.
// A pass is exit 0.
//
// Today it exits 1 with six panes. With BUDGET_PANES=3 it exits 0. It joins gates:electron at milestone 1,
// when the renderer holds no long-lived socket. SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page, type Request } from "playwright";
import { PaneDrawnConnection, Signal } from "../../web/vm/signals.gen";
import { launchArgs, waitForApp, windowRecords, type Launch } from "./lib/electron";
import { bigWorkspace } from "./lib/multipane";
import { backendPids } from "./lib/procs";
import { scratchDir } from "./lib/scratch";

const PANES = Number(process.env.BUDGET_PANES ?? 6);
const READ_BOUND = 5_000;
const WATCH_BOUND = 2_000;
const REPLY_BOUND = 10_000;
const ATTACH_BOUND = 10_000;
const QUIT_BOUND = 3_000;
const POLL_MS = 50;
const STREAM_LINES = 1_500;
// One line every 0.2 s for 5 minutes: the turn is still running when the last step ends.
const STREAM_COMMAND = `i=0; while [ $i -lt ${STREAM_LINES} ]; do i=$((i+1)); echo "budget tick $i abcdefghijklmnopqrstuvwxyz"; sleep 0.2; done`;
const BIG_TEXT_LINES = 100_000;
const BIG_BIN_BYTES = 3 * 1024 * 1024;
const BIG_TEXT_LAST = `line ${String(BIG_TEXT_LINES).padStart(7, "0")}`;

// ── what the network did ──────────────────────────────────────────────────────────────────────────

interface Tracked { method: string; path: string; type: string; t0: number; tResponse: number | null; tEnd: number | null }
const tracked: Tracked[] = [];
let peakStreams = 0;

const isStream = (entry: Tracked) => entry.type === "eventsource";
const streamsOpen = () => tracked.filter((entry) => isStream(entry) && entry.tResponse !== null && entry.tEnd === null);
const pendingNow = () => tracked.filter((entry) => entry.tResponse === null && entry.tEnd === null);

function watchNetwork(win: Page, origin: string): void {
  const byRequest = new Map<Request, Tracked>();
  win.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith(`${origin}/api/`)) return;
    const entry: Tracked = { method: request.method(), path: url.slice(origin.length), type: request.resourceType(), t0: Date.now(), tResponse: null, tEnd: null };
    byRequest.set(request, entry);
    tracked.push(entry);
  });
  win.on("response", (response) => {
    const entry = byRequest.get(response.request());
    if (!entry) return;
    entry.tResponse = Date.now();
    peakStreams = Math.max(peakStreams, streamsOpen().length);
  });
  const ended = (request: Request) => {
    const entry = byRequest.get(request);
    if (entry && entry.tEnd === null) entry.tEnd = Date.now();
  };
  win.on("requestfinished", ended);
  win.on("requestfailed", ended);
}

// ── steps and their verdicts ──────────────────────────────────────────────────────────────────────

interface Verdict { name: string; bound: number; ms: number; ok: boolean; why: string }
const verdicts: Verdict[] = [];
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Polls `read` every 50 ms until `ok` holds or `bound` ms pass; throws naming what was last read. */
async function until<T>(what: string, bound: number, read: () => Promise<T>, ok: (value: T) => boolean): Promise<T> {
  const deadline = Date.now() + bound;
  let value = await read();
  while (!ok(value)) {
    if (Date.now() >= deadline) throw new Error(`${what}; last read ${JSON.stringify(value)?.slice(0, 160)}`);
    await sleep(POLL_MS);
    value = await read();
  }
  return value;
}

/** One named step with a bound. Returns whether it held; a miss is recorded, never thrown, so the steps
 *  that do not depend on it still run and the report holds every miss. */
async function step(name: string, bound: number, fn: () => Promise<void>): Promise<boolean> {
  const started = Date.now();
  try {
    await fn();
    verdicts.push({ name, bound, ms: Date.now() - started, ok: true, why: "" });
    return true;
  } catch (err) {
    verdicts.push({ name, bound, ms: Date.now() - started, ok: false, why: (err as Error).message.split("\n")[0] });
    return false;
  }
}

// ── reading and driving the window ────────────────────────────────────────────────────────────────

interface PaneState { sessionId: string | null; connection: string; parkReason: string | null; workspacePath: string | null; envelopes: number }

const paneState = (win: Page, pane: number) => win.evaluate<PaneState | null>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return null;
  var s = c.snapshot();
  return { sessionId: s.sessionId, connection: s.connection, parkReason: s.parkReason, workspacePath: s.workspacePath, envelopes: s.rawEnvelopes.length };
})()`);

/** Starts the attach and returns: the controller's own requests may queue, so the page's promise is not awaited. */
async function startAttach(win: Page, pane: number, sessionId: string): Promise<void> {
  await win.evaluate(`(function () {
    var vm = window.__vm;
    var c = vm.get(${pane}) || vm.spawn(${pane});
    c.attachExisting(${JSON.stringify(sessionId)});
    return null;
  })()`);
}

const paneCount = (win: Page) => win.evaluate<number>("document.querySelectorAll('[data-pane]').length");

async function splitPane(win: Page, count: number): Promise<void> {
  await win.keyboard.press(count % 2 === 0 ? "Meta+d" : "Meta+Shift+d");
  await until(`${count} panes drawn`, 10_000, () => paneCount(win), (shown) => shown === count);
}

async function focusPane(win: Page, pane: number): Promise<void> {
  const box = await win.locator(`[data-pane="${pane}"]`).first().boundingBox();
  if (!box) throw new Error(`pane ${pane} has no box`);
  await win.mouse.click(box.x + Math.min(40, box.width / 2), box.y + Math.min(80, box.height / 2));
}

const editorShown = (win: Page) => win.evaluate<boolean>("Array.from(document.querySelectorAll('[data-editor-view]')).some(function (e) { return e.offsetParent !== null; })");

async function setEditor(win: Page, on: boolean, bound: number): Promise<void> {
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

interface Workspace { root: string; session: string; pane: number; label: string }

const at = (ws: Workspace, what: string) => `${ws.label} ${what}`;

async function typeAndSave(win: Page, app: ElectronApplication, ws: Workspace): Promise<void> {
  const typed = `budget-${ws.label.replace(" ", "-")}-needle `;
  await win.locator("[data-editor-code]").first().click();
  await win.keyboard.press("Meta+ArrowUp");
  await win.keyboard.type(typed);
  // ⌘S is the File ▸ Save menu item (menu-save): a native accelerator, which the page's key events do not reach.
  await app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-save")?.click(); });
  await until("save_me.txt on disk", READ_BOUND, () => Promise.resolve(readFileSync(join(ws.root, "save_me.txt"), "utf8")), (text) => text.startsWith(typed));
}

async function scrollToEnd(win: Page): Promise<void> {
  await win.locator("[data-editor-code]").first().click();
  await win.keyboard.press("Meta+ArrowDown");
  await until("the last line", READ_BOUND, () => codeText(win), (text) => text.includes(BIG_TEXT_LAST));
}

async function exerciseFiles(win: Page, app: ElectronApplication, ws: Workspace): Promise<void> {
  const shown = await step(at(ws, "open save_me.txt"), READ_BOUND, () => openTabNamed(win, "save_me.txt", "save me"));
  if (shown) await step(at(ws, "type and save lands on disk"), READ_BOUND, () => typeAndSave(win, app, ws));
  const big = await step(at(ws, `open big.txt (${BIG_TEXT_LINES} lines)`), READ_BOUND, () => openTabNamed(win, "big.txt", "line 0000001"));
  if (big) await step(at(ws, "scroll big.txt to its end"), READ_BOUND, () => scrollToEnd(win));
}

async function exerciseSliceReads(win: Page, ws: Workspace): Promise<void> {
  const base = `/api/session/${encodeURIComponent(ws.session)}`;
  await step(at(ws, "lines read of big.txt"), READ_BOUND, () => pageRequest(win, `${ws.label}-lines`, `${base}/lines?path=big.txt&from=${BIG_TEXT_LINES - 1000}&count=1000`));
  await step(at(ws, "bytes read of big.bin"), READ_BOUND, () => pageRequest(win, `${ws.label}-bytes`, `${base}/bytes?path=big.bin&offset=${BIG_BIN_BYTES - 262_144}&length=262144`));
}

async function exerciseWatch(win: Page, ws: Workspace): Promise<void> {
  const watchPath = `/api/session/${encodeURIComponent(ws.session)}/files/watch`;
  const watching = await step(at(ws, "the watch stream opens"), READ_BOUND, async () => {
    await until("the files/watch response", READ_BOUND, () => Promise.resolve(tracked.filter((entry) => entry.path.startsWith(watchPath) && entry.tResponse !== null && entry.tEnd === null).length), (open) => open > 0);
    await sleep(800);
  });
  if (!watching) return;
  const name = `watch_${ws.label.replace(" ", "_")}.txt`;
  await step(at(ws, "a file written on disk shows in the tree"), WATCH_BOUND, async () => {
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

async function exercise(win: Page, app: ElectronApplication, ws: Workspace): Promise<void> {
  if (!await step(at(ws, "focus the pane"), READ_BOUND, () => focusPane(win, ws.pane))) return;
  if (!await step(at(ws, "open the editor"), READ_BOUND, () => setEditor(win, true, READ_BOUND))) return;
  const listed = await step(at(ws, "tree lists the workspace"), READ_BOUND, async () => { await until("a tree row", READ_BOUND, () => treeRows(win), (rows) => rows.length > 0); });
  if (listed) await exerciseFiles(win, app, ws);
  await exerciseSliceReads(win, ws);
  if (listed) await exerciseWatch(win, ws);
  await step(at(ws, "search settles"), READ_BOUND, () => exerciseSearch(win));
  await step(at(ws, "leave the editor"), READ_BOUND, () => setEditor(win, false, READ_BOUND));
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

function fixtures(tag: string): string {
  const { root } = bigWorkspace(tag);
  writeFileSync(join(root, "save_me.txt"), "save me, first line\nsecond line\n");
  writeFileSync(join(root, "big.txt"), Array.from({ length: BIG_TEXT_LINES }, (_, index) => `line ${String(index + 1).padStart(7, "0")} of the budget gate's large file, padded to a useful width\n`).join(""));
  const bin = Buffer.alloc(BIG_BIN_BYTES);
  for (let index = 1; index < bin.length; index++) bin[index] = index % 251;
  writeFileSync(join(root, "big.bin"), bin);
  return root;
}

function smallWorkspace(tag: string): string {
  const root = scratchDir(`budget-${tag}-`);
  writeFileSync(join(root, "note.txt"), "a workspace for a streaming pane\n");
  return root;
}

function printVerdicts(): void {
  console.log("connection_budget: step | bound ms | took ms | verdict");
  for (const verdict of verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
}

interface Session { origin: string; post(path: string, body: unknown): Promise<Record<string, unknown>> }

function sessionApi(origin: string): Session {
  return {
    origin,
    async post(path, body) {
      const response = await fetch(origin + path, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error(`POST ${path}: HTTP ${response.status} ${await response.text()}`);
      return await response.json() as Record<string, unknown>;
    },
  };
}

async function createSession(api: Session, name: string, workspace: string, streaming: boolean): Promise<string> {
  const made = await api.post("/api/session", {
    driver: "deterministic", name, workspace, make_repository: false,
    ...(streaming ? { driver_params: { script: [["bash", [STREAM_COMMAND]]] } } : {}),
  });
  return made.session_id as string;
}

/** The session panes, one stream each, then every session's turn running. */
async function startStreams(win: Page, api: Session, sessions: string[]): Promise<void> {
  for (let pane = 1; pane <= sessions.length; pane++) {
    if (pane > 1) await splitPane(win, pane);
    await startAttach(win, pane, sessions[pane - 1]);
    await step(`pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} connected`, ATTACH_BOUND, () => paneState(win, pane), (state) => state?.sessionId === sessions[pane - 1] && state.connection === String(PaneDrawnConnection.CONNECTED));
    });
  }
  const before = await Promise.all(sessions.map((_, index) => paneState(win, index + 1)));
  // POST /turn answers when the turn parks, which is after the five minutes the script runs: not awaited.
  for (const id of sessions) void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  for (let pane = 1; pane <= sessions.length; pane++) {
    await step(`pane ${pane} receives its streaming turn`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} envelopes grow`, ATTACH_BOUND, () => paneState(win, pane), (state) => (state?.envelopes ?? 0) >= (before[pane - 1]?.envelopes ?? 0) + 5);
    });
  }
}

async function extraSession(win: Page, session: string): Promise<void> {
  const pane = PANES + 1;
  await step("the extra session's pane opens", READ_BOUND, async () => {
    await splitPane(win, pane);
    await startAttach(win, pane, session);
    await until("the extra pane bound", READ_BOUND, () => paneState(win, pane), (state) => state?.sessionId === session);
  });
  await step("the extra session's reply streams in", REPLY_BOUND, async () => {
    const bar = win.locator(`[data-pane="${pane}"] textarea[data-input-bar]`).first();
    await bar.waitFor({ state: "visible", timeout: REPLY_BOUND });
    await bar.fill("hello");
    await win.keyboard.press("Enter");
    await until("the reply parked", REPLY_BOUND, () => paneState(win, pane), (state) => !!state?.parkReason);
  });
}

/** ⌘Q as the app's own quit, timed to its process's exit and its backend's. */
async function quit(app: ElectronApplication, launch: Launch): Promise<void> {
  const gone = new Promise<void>((resolve) => app.process().once("exit", () => resolve()));
  const started = Date.now();
  await app.evaluate(({ app: electronApp }) => { electronApp.quit(); });
  await gone;
  for (let tick = 0; tick < 100 && backendPids(launch.state).length > 0; tick++) await sleep(100);
  const ms = Date.now() - started;
  console.log(`connection_budget: quit took ${ms} ms (bound ${QUIT_BOUND} ms)`);
  verdicts.push({ name: "quit", bound: QUIT_BOUND, ms, ok: ms <= QUIT_BOUND, why: `the quit took ${ms} ms` });
}

/** The tags the run left: the window's STREAM_ATTACHED and the server's editor-read tags. */
function printTrace(launch: Launch): void {
  const attached = windowRecords(launch).filter((record) => record.name === String(Signal.STREAM_ATTACHED)).length;
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  const names = readFileSync(join(traces, boot, "server.jsonl"), "utf8").split("\n").filter(Boolean).map((line) => (JSON.parse(line) as { name: string }).name);
  const count = (tag: Signal) => names.filter((name) => name === String(tag)).length;
  console.log(`connection_budget: trace — STREAM_ATTACHED ${attached}; FILES_LISTED ${count(Signal.FILES_LISTED)}, FILE_READ ${count(Signal.FILE_READ)}, FILES_SEARCHED ${count(Signal.FILES_SEARCHED)}, FILE_WRITTEN ${count(Signal.FILE_WRITTEN)}, FILE_LINES_READ ${count(Signal.FILE_LINES_READ)}, FILE_BYTES_READ ${count(Signal.FILE_BYTES_READ)}, FILES_WATCH_OPENED ${count(Signal.FILES_WATCH_OPENED)}`);
}

/** The exit code and what is printed for it. The pending list is read before the quit changes it. */
function verdict(pending: string[], open: string[]): number {
  const missed = verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(`connection_budget: ok — ${PANES} session panes streaming (peak ${peakStreams} streams open), two editors read, searched, saved and watched, the extra session replied, quit in ${verdicts[verdicts.length - 1].ms} ms`);
    return 0;
  }
  const budget = pending.length > 0 && missed.some((entry) => entry.name !== "quit");
  console.error(`connection_budget: FAIL (${budget ? "budget" : "not the budget"}) — ${missed.length} step(s) missed; ${open.length} streams open at the end (peak ${peakStreams}); ${pending.length} request(s) pending`);
  for (const line of pending) console.error(`  pending: ${line}`);
  for (const entry of missed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}`);
  return budget ? 1 : 2;
}

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  const win = await app.firstWindow({ timeout: 30_000 });
  await waitForApp(win);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
  const origin = new URL(win.url()).origin;
  watchNetwork(win, origin);
  const api = sessionApi(origin);
  const roots = [fixtures("alpha"), fixtures("beta"), ...Array.from({ length: PANES - 2 }, (_, index) => smallWorkspace(`p${index + 3}`))];
  const sessions = await Promise.all(roots.map((root, index) => createSession(api, `budget-${index + 1}`, root, true)));
  const extra = await createSession(api, "budget-extra", smallWorkspace("extra"), false);

  await startStreams(win, api, sessions);
  console.log(`connection_budget: ${PANES} session panes; ${streamsOpen().length} streams open in the window before the editors (peak ${peakStreams})`);
  await win.screenshot({ path: join(shots, "panes.png") });
  for (let index = 0; index < 2; index++) {
    const state = await paneState(win, index + 1);
    await exercise(win, app, { root: state?.workspacePath ?? roots[index], session: sessions[index], pane: index + 1, label: `editor ${index + 1}` });
  }
  await extraSession(win, extra);
  await win.screenshot({ path: join(shots, "end.png") });

  const pending = pendingNow().map((entry) => `${entry.method} ${entry.path} (${entry.type}), pending ${Date.now() - entry.t0} ms`);
  const open = streamsOpen().map((entry) => entry.path);
  printVerdicts();
  console.log(`connection_budget: streams open at the end ${open.length}, peak ${peakStreams}`);
  for (const path of open) console.log(`  stream open: ${path}`);
  await quit(app, launch);
  printTrace(launch);
  return verdict(pending, open);
}

async function main(): Promise<void> {
  if (!Number.isInteger(PANES) || PANES < 2) throw new Error(`BUDGET_PANES=${String(process.env.BUDGET_PANES)}: two session panes at least, one for each editor`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-657-${stamp}-${PANES}-panes`);
  mkdirSync(shots, { recursive: true });
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`connection_budget: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
