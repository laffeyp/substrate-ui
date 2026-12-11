// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The four-windows load gate (sprint 664; connection-architecture refactor, stage 1). Every window shares one
// network session: electron/main.ts creates each BrowserWindow with no `partition`, so Chromium's limit of six
// connections per origin is one pool for all windows together, not one per window. No other gate runs more than
// one window under load; new_window.ts and electron_security.ts open a second window and do nothing in it. This
// gate runs the shape the app is used in: WINDOWS windows (default 4), each with PANES session panes (default 3)
// attached to sessions whose turns stream, and the editor open on a workspace of its own in the first pane.
//
// What it drives (round 2 of the card adds the window's own load, a reload and the window's own turns). The windows open
// one at a time, File > New Window (menu-new-window) per window, each after the earlier ones hold their streams. Each
// window is timed from main's WINDOW_OPENED to its own WINDOW_BOOTED and to its four boot loaders settled (/api/models,
// /api/session, /api/workspaces, /api/bundles: web/reveal.ts), both within 5 s: the page, its module script and its
// stylesheet come from the daemon's origin and queue in the pool the earlier windows' streams fill (inventory rows M02,
// P01), which no gate that watches /api/ alone can see. In each window the streams of lib/window_load.ts (a bash that
// prints a line every 0.2 s for five minutes) start from the pane's input bar (the `window` turn mode card 657 round 2
// added), so each running turn's held POST /turn sits in the pool beside its stream: twelve streams plus twelve held
// requests, not twelve streams alone. Then in every window AT ONCE what a person does in the editor (the same run card
// 657's gate makes in one window): list the tree, open a file, type and save it, open and scroll a 100,000-line file, read
// a lines page and a bytes page, let the file watch fire, search. Then one more session in a new pane of the last window
// that came up takes a turn (a pane whose turn is streaming cannot take another). Then the last window is reloaded through
// webContents.reload(), the call main makes on the crash and unresponsive-window recoveries (electron/main.ts:791, :826),
// timed to its WINDOW_BOOTED and loaders again (5 s), and its pane 1 attaches again (10 s, card 657's attach bound). Then
// window 2 closes, and the streams open before and after are counted. Then the app quits as ⌘Q does (app.quit(), the call
// 657 times).
//
// Bounds, each with the request named on failure: a window's first paint and boot loaders settle in 5 s from WINDOW_OPENED;
// every editor read and search settles in 5 s; each save lands on disk in 5 s; a watch change shows in its window's tree in
// 2 s; the new turn's reply streams into its pane in 10 s; the reload boots in 5 s and the pane attaches in 10 s; closing
// a window leaves no connection beyond what the other windows account for in 3 s; the quit takes at most 3 s. Card 658's
// baseline for ⌘Q is not built; the bound is the 3000 ms card 657 uses (its header puts the design review's baseline near
// 1 s). WINDOW_REOPENED is not asserted: main writes it only inside the recovery dialogs' handlers, not for a reload made
// by the call alone.
//
// How it reads the requests: Playwright's request, response, finished and failed events for each window, which
// fire in the renderer before Chromium's per-origin queue, so a request held in the queue is a request with no
// response, and, since sprint 695, the client boundary of each window (lib/window_load.ts `Network.watchClient`): the panes'
// requests and streams and the window link's requests, which run in the window's host and which Chromium never sees. The four
// boot loaders are read from the controller's own signals (SESSIONS_LOADED and the others, written when the answer is handled)
// and, in a window whose tracker was in place before they ran, from the client boundary; the page's resource timing, which
// the gate read before, no longer carries them. Each request keeps the streams open in its window and in all windows at
// the moment it was sent. Chromium's own connections to the daemon are counted from the operating system
// (lsof) at the points the report names. A failed run names the requests still without a response, by window
// and pane (the pane is the one whose session the request's path names; a request with no session in its path is
// the window's own), with their age. A step that fails with no request pending is a different failure: exit 2.
// The budget's failure is exit 1. A pass is exit 0.
//
// WINDOW_TURNS=node (default) starts each streaming turn from this process, as round 1 did, so the turn's POST is outside
// every window's pool; WINDOW_TURNS=window starts it from the pane's input bar, as card 657's BUDGET_TURNS=window does, so
// each running turn's POST /turn is held beside its stream. With turns from the window an editor's two watch streams and
// two held POSTs fill the pool at two panes (2 streams + 2 held + 2 watch = 6), so the small passing size there is
// WINDOWS=1 PANES=1. Milestone 1 requires both modes.
//
// Today it exits 1 with four windows of three panes: twelve streams and twelve held turns compete for six connections.
// With WINDOWS=1 PANES=2 it exits 0. It joins gates:electron at milestone 1, when the renderer holds no long-lived
// socket. One screenshot per window is written when its boot is measured, one when its search has settled (editor open),
// and one when the run ends. SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type JSHandle, type Page } from "playwright";
import { Signal } from "../../web/vocabulary/signals.gen";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import {
  ATTACH_BOUND, QUIT_BOUND, Network, Steps, chromiumConnections, createSession, editorWorkspace, exercise, extraSession, fileServiceRecords, isTurnPost,
  paneState, plantHang, quit, reportTracker, sessionApi, sleep, smallWorkspace, startAttach, startStreams, until, type Ctx, type HangPlant, type Session, type TurnStart,
} from "./lib/window_load";
import { PaneDrawnConnection } from "../../web/vocabulary/signals.gen";

const WINDOWS = Number(process.env.WINDOWS ?? 4);
const PANES = Number(process.env.PANES ?? 3);
/** Who starts the streaming turns (lib/window_load.ts TurnStart), as card 657's BUDGET_TURNS does: `node` this process, so the
 *  turn's POST is outside every window's pool (round 1); `window` each pane's input bar, so the POST stays held beside the
 *  pane's stream until the turn parks (inventory row C17). Milestone 1 requires both. */
const TURNS = (process.env.WINDOW_TURNS ?? "node") as TurnStart;
const CLOSE_BOUND = 3_000;
/** From WINDOW_OPENED (or the reload call) to WINDOW_BOOTED, and to the four boot loaders settled. */
const BOOT_BOUND = 5_000;
/** How long after the bound the files are read for a record that was written late; the times judged are the records'. */
const BOOT_GRACE = 1_000;
/** The requests web/reveal.ts makes at boot (`loadDriverRoster`, `loadLiveSessions`, `loadRecentWorkspaces`, `loadBundleRoster`). */
const BOOT_LOADERS = ["/api/models", "/api/session", "/api/workspaces", "/api/bundles"];
const TOP_SLOWEST = 20;
const MAX_PENDING_LINES = 40;

interface Win {
  no: number;
  /** The BrowserWindow id main gave it: the number in the window's trace file name. */
  id: number;
  /** The page Playwright reports for the window. A window whose page is held in the connection queue has none yet:
   *  Playwright reports a window once its document is loaded, so a starved window is known by main's trace alone. */
  page: Page | null;
  bw: JSHandle | null;
  ctx: Ctx | null;
  sessions: string[];
  extra: string | null;
  /** WINDOW_BOOTED and the four boot loaders came within BOOT_BOUND, so the window can be driven. */
  booted: boolean;
  /** What main says of a window whose boot missed: its page still loading, and the connections the daemon holds then. */
  note: string;
}

/** A window that is booted and drawn: the gate can act in it. */
type Drawn = Win & { page: Page; bw: JSHandle; ctx: Ctx };
const isDrawn = (host: Win): host is Drawn => host.booted && host.page !== null && host.bw !== null && host.ctx !== null;

const net = new Network();
let plant: HangPlant | null = null;
const steps = new Steps(() => streamLine(), () => pendingNames());
const verdicts = steps.verdicts;
const wins: Win[] = [];
const owner = new Map<string, { win: number; pane: number }>();
let port = "";
let origin = "";

// ── what the report says ──────────────────────────────────────────────────────────────────────────

/** Streams open now, per window and in total, as one line. */
function streamLine(): string {
  const per = wins.filter((host) => !host.page?.isClosed()).map((host) => `w${host.no} ${net.streamsOpen(host.no).length}`).join(", ");
  return `streams open: ${per}; total ${net.streamsOpen().length}`;
}

/** The window and pane a request belongs to. A path that names a session (`/api/session/<id>/...`,
 *  `/api/records/<id>/...`) names its pane. A request with no session in its path (`/api/models`, `/api/bundles`,
 *  `/api/workspaces`) is the window's own; when the same window sent a pane's session read (`GET /api/session/<id>`,
 *  which the controller makes when it attaches) within ATTACH_WINDOW_MS of it, the pane's attach is named. */
const ATTACH_WINDOW_MS = 500;
function whose(entry: { win: number; path: string; t0: number }): string {
  const named = /^\/api\/(?:session|records)\/([^/?]+)/.exec(entry.path);
  const found = named ? owner.get(decodeURIComponent(named[1])) : undefined;
  if (found && found.win === entry.win) return `w${found.win} pane ${found.pane}`;
  const attach = net.tracked.find((other) => other.win === entry.win && /^\/api\/session\/[^/?]+$/.test(other.path) && Math.abs(other.t0 - entry.t0) <= ATTACH_WINDOW_MS);
  const attached = attach ? owner.get(decodeURIComponent(attach.path.slice("/api/session/".length))) : undefined;
  if (attached && attached.win === entry.win) return `w${entry.win} app-level, sent with pane ${attached.pane}'s attach`;
  return `w${entry.win} app-level (no session in the path)`;
}

/** The requests without a response now, each named by window and pane; the held turn POSTs are not among them (a running turn's
 *  POST is answered when the turn parks, so it is held by design, and the report counts them apart). */
function pendingNames(): string[] {
  const unloaded = wins.filter((host) => !host.booted && host.note).map((host) => `w${host.no} app-level: the window's own page (its document, module script and stylesheet, requested from the daemon's origin) is ${host.note}`);
  const requests = net.pendingNow().filter((entry) => !isTurnPost(entry)).map((entry) => `${whose(entry)}: ${entry.method} ${entry.path} (${entry.type}), pending ${Date.now() - entry.t0} ms; streams open when sent: window ${entry.streamsInWindow}, total ${entry.streamsTotal}`);
  return [...unloaded, ...requests];
}

function printVerdicts(): void {
  console.log("four_windows_load: step | bound ms | took ms | streams open when it started | verdict");
  for (const verdict of verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.streams || "-"} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
}

/** How long each request that was answered waited for its response, by window, and the slowest of all. */
function printQueueTimes(): void {
  const answered = net.tracked.filter((entry) => entry.tResponse !== null && entry.type !== "eventsource");
  console.log(`four_windows_load: queue time (request sent to first byte), ${answered.length} answered requests that are not streams`);
  for (const host of wins) {
    const mine = answered.filter((entry) => entry.win === host.no).map((entry) => (entry.tResponse as number) - entry.t0);
    const max = mine.length ? Math.max(...mine) : 0;
    const slow = mine.filter((ms) => ms > 1_000).length;
    console.log(`  w${host.no}: ${mine.length} requests, slowest ${max} ms, ${slow} over 1000 ms`);
  }
  const slowest = [...answered].sort((a, b) => ((b.tResponse as number) - b.t0) - ((a.tResponse as number) - a.t0)).slice(0, TOP_SLOWEST);
  for (const entry of slowest) {
    console.log(`  slowest: ${(entry.tResponse as number) - entry.t0} ms | ${whose(entry)} | ${entry.method} ${entry.path} (${entry.type}) | streams open when sent: window ${entry.streamsInWindow}, total ${entry.streamsTotal}`);
  }
}

// ── the windows ───────────────────────────────────────────────────────────────────────────────────

/** Starts reading a window's network. Called at once from the `window` event: the page's own load is what card 664 round 2
 *  measures, so no listener may wait for the page to be drawn. */
function watchWindow(page: Page, no: number): void {
  net.watch(page, origin, no);
  void net.watchClient(page, no).catch(() => undefined);
}

/** The windows File > New Window has made whose page Playwright has not reported yet, oldest first. */
const awaitingPage: Win[] = [];

/** One handler for every window after the first: the page's network is read from its creation. Pages arrive in the order the
 *  windows were made, which the id check in `ready` confirms for a window that boots. */
function onWindow(page: Page): void {
  const host = awaitingPage.shift();
  if (!host) return;
  host.page = page;
  watchWindow(page, host.no);
}

/** The window is drawn: its handles, its content size set, and `window.__vm` there. `ctx` is how the shared drivers act in it. */
async function ready(app: ElectronApplication, host: Win, shots: string): Promise<Drawn> {
  const page = host.page as Page;
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  const id = await bw.evaluate((handle) => (handle as unknown as { id: number }).id);
  if (id !== host.id) throw new Error(`w${host.no} is BrowserWindow ${host.id} in main's trace and ${id} in Playwright: the windows' pages did not come in the order the windows were made`);
  await bw.evaluate((handle) => (handle as unknown as { setContentSize(width: number, height: number): void }).setContentSize(1512, 945));
  // File > Save is a native accelerator that reaches the window main calls current, which is the last window made while
  // no window has the focus (a gate's windows take none). Each window's save is main's own send, aimed at this one:
  // `win.webContents.send("menu:save")`, the line electron/menu.ts runs for that item.
  const save = () => bw.evaluate((handle) => { (handle as unknown as { webContents: { send(channel: string, payload: unknown): void } }).webContents.send("menu:save", null); });
  const shot = async () => { await page.screenshot({ path: join(shots, `window-${host.no}-measured.png`) }); };
  host.bw = bw;
  host.ctx = { win: page, net, steps, save, shot };
  return host as Drawn;
}

/** A new window: File > New Window, as a person makes it, with the listener for its page set first. Main's trace names it
 *  (WINDOW_OPENED, in the order the windows were made) before its page exists. Window 1 is the one the app opened. */
async function openWindow(app: ElectronApplication, launch: Launch, no: number): Promise<{ host: Win; openedAt: number }> {
  if (no === 1) {
    const first = await app.firstWindow({ timeout: 30_000 });
    await net.watchClient(first, 1);
    // Window 1 is created before the gate attaches, and its origin is not known before it is drawn; its own boot is read from
    // the trace and the page's resource timing, which hold what happened before the listener.
    await waitForApp(first);
    origin = new URL(first.url()).origin;
    port = new URL(origin).port;
    watchWindow(first, 1);
    app.on("window", onWindow);
    const opened = await until("window 1's WINDOW_OPENED in main.jsonl", 5_000, () => Promise.resolve(openedRecords(launch)), (records) => records.length >= 1);
    return { host: { no, id: opened[0].id, page: first, bw: null, ctx: null, sessions: [], extra: null, booted: false, note: "" }, openedAt: opened[0].wall };
  }
  const host: Win = { no, id: -1, page: null, bw: null, ctx: null, sessions: [], extra: null, booted: false, note: "" };
  awaitingPage.push(host);
  await app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-new-window")?.click(); });
  const opened = await until(`w${no}'s WINDOW_OPENED in main.jsonl`, 5_000, () => Promise.resolve(openedRecords(launch)), (records) => records.length >= no);
  host.id = opened[no - 1].id;
  return { host, openedAt: opened[no - 1].wall };
}

// ── a window's own load ───────────────────────────────────────────────────────────────────────────

function tracesDir(launch: Launch): string {
  const traces = join(launch.state, "electron", "logs", "traces");
  return join(traces, readdirSync(traces).sort().pop() as string);
}

/** The `wall` times, in ms since the epoch, of the records named `tag` in one trace file; none when the file is not written yet. */
function wallsOf(launch: Launch, file: string, tag: Signal, windowId?: number): number[] {
  let text: string;
  try { text = readFileSync(join(tracesDir(launch), file), "utf8"); } catch { return []; }
  const walls: number[] = [];
  for (const line of text.split("\n")) {
    if (!line.includes(`"${String(tag)}"`)) continue;
    const record = JSON.parse(line) as { name: string; wall: string; window_id: number | null };
    if (record.name === String(tag) && (windowId === undefined || record.window_id === windowId)) walls.push(Date.parse(record.wall));
  }
  return walls;
}

/** main.jsonl's WINDOW_OPENED records, in the order main wrote them: the window id and the wall time of each. */
function openedRecords(launch: Launch): { id: number; wall: number }[] {
  let text: string;
  try { text = readFileSync(join(tracesDir(launch), "main.jsonl"), "utf8"); } catch { return []; }
  const found: { id: number; wall: number }[] = [];
  for (const line of text.split("\n")) {
    if (!line.includes(`"${String(Signal.WINDOW_OPENED)}"`)) continue;
    const record = JSON.parse(line) as { name: string; wall: string; window_id: number };
    if (record.name === String(Signal.WINDOW_OPENED)) found.push({ id: record.window_id, wall: Date.parse(record.wall) });
  }
  return found;
}

const bootedWalls = (launch: Launch, host: Win) => wallsOf(launch, `window-${host.id}.jsonl`, Signal.WINDOW_BOOTED);

/** The signal the controller writes when each boot loader's answer is handled (web/controller/run_controller.ts `loadDriverRoster`,
 *  `loadLiveSessions`, `loadRecentWorkspaces`, `loadBundleRoster`). */
const LOADER_SIGNAL: Record<string, Signal> = {
  "/api/models": Signal.DRIVER_ROSTER_LOADED, "/api/session": Signal.SESSIONS_LOADED, "/api/workspaces": Signal.WORKSPACES_LOADED, "/api/bundles": Signal.BUNDLE_ROSTER_LOADED,
};

/** The boot loaders the window has finished since `ref`, by path, as the time each was answered, in ms since the epoch: the earliest of the
 *  page's resource timing (a request the page itself sent), the client boundary (the tracker, when it was in place before the loader ran)
 *  and the controller's signal for it in the window's trace. Each loader runs once per document, so the first reading at or after `ref`
 *  is the document's. */
async function loadersDone(launch: Launch, host: Win, ref: number): Promise<Map<string, number>> {
  const done = new Map<string, number>();
  const note = (path: string, at: number) => { if (at >= ref && at < (done.get(path) ?? Infinity)) done.set(path, at); };
  for (const entry of await resourceEnds(host.page)) note(entry.path, entry.end);
  for (const entry of net.tracked) {
    if (entry.win === host.no && entry.via !== "network" && entry.method === "GET" && BOOT_LOADERS.includes(entry.path) && entry.tResponse !== null) note(entry.path, entry.tResponse);
  }
  for (const path of BOOT_LOADERS) {
    for (const wall of wallsOf(launch, `window-${host.id}.jsonl`, LOADER_SIGNAL[path])) note(path, wall);
  }
  return done;
}

/** The boot loaders' paths the page's own resource timing holds, each with the end of its response. */
async function resourceEnds(page: Page | null): Promise<{ path: string; end: number }[]> {
  if (!page) return [];
  const entries = await page.evaluate(() => (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).map((entry) => ({ name: entry.name, end: performance.timeOrigin + entry.responseEnd }))).catch(() => []);
  return entries.map((entry) => ({ path: new URL(entry.name).pathname, end: entry.end })).filter((entry) => BOOT_LOADERS.includes(entry.path));
}

interface BootRead { bootedMs: number | null; loadersMs: number | null; each: string; missing: string[] }

/** One look at a boot: the `nth` WINDOW_BOOTED record of the window's file and the four boot loaders, as ms after `ref`. */
async function readBoot(launch: Launch, host: Win, ref: number, nth: number): Promise<BootRead> {
  const booted = bootedWalls(launch, host)[nth];
  const done = await loadersDone(launch, host, ref);
  const bootedMs = booted === undefined ? null : Math.round(booted - ref);
  const loadersMs = done.size === BOOT_LOADERS.length ? Math.round(Math.max(...done.values()) - ref) : null;
  const each = BOOT_LOADERS.map((path) => `${path} ${done.has(path) ? `${Math.round((done.get(path) as number) - ref)} ms` : "not settled"}`).join(", ");
  const missing = [...(bootedMs === null ? ["WINDOW_BOOTED not recorded"] : []), ...BOOT_LOADERS.filter((path) => !done.has(path)).map((path) => `${path} not settled`)];
  return { bootedMs, loadersMs, each, missing };
}

/** The boot's misses: a record or a loader absent, or later than BOOT_BOUND. */
function bootMisses(read: BootRead): string[] {
  const late = [];
  if (read.bootedMs !== null && read.bootedMs > BOOT_BOUND) late.push(`WINDOW_BOOTED ${read.bootedMs} ms`);
  if (read.loadersMs !== null && read.loadersMs > BOOT_BOUND) late.push(`boot loaders ${read.loadersMs} ms`);
  return [...read.missing, ...late];
}

/** One boot, measured from `ref` (ms since the epoch): the `nth` WINDOW_BOOTED record of the window's file, and the four boot
 *  loaders. Both must be at most BOOT_BOUND after `ref`; a miss names which, and the window's requests still without a response. */
async function measureBoot(app: ElectronApplication, launch: Launch, host: Win, what: string, ref: number, nth: number, shot: string): Promise<void> {
  let read = await readBoot(launch, host, ref, nth);
  while (read.missing.length > 0 && Date.now() <= ref + BOOT_BOUND + BOOT_GRACE) {
    await sleep(100);
    read = await readBoot(launch, host, ref, nth);
  }
  console.log(`four_windows_load: ${what}: WINDOW_BOOTED ${read.bootedMs === null ? "not recorded" : `${read.bootedMs} ms`}; boot loaders settled ${read.loadersMs === null ? "no" : `${read.loadersMs} ms`} (${read.each}); bound ${BOOT_BOUND} ms; streams open then: ${streamLine()}`);
  await host.page?.screenshot({ path: shot, timeout: 5_000 }).catch(() => undefined);
  const misses = bootMisses(read);
  if (misses.length > 0) throw new Error(await bootMissMessage(app, host, what, ref, misses));
}

/** What a missed boot says: which parts, the window's requests without a response, and what main and the operating system
 *  show of the connections. A window whose page never loaded is known by main alone, and its note is kept for the report. */
async function bootMissMessage(app: ElectronApplication, host: Win, what: string, ref: number, misses: string[]): Promise<string> {
  const waiting = net.pendingNow(host.no).filter((entry) => !isTurnPost(entry)).map((entry) => `${entry.method} ${entry.path} (${entry.type}) pending ${Date.now() - entry.t0} ms`);
  const state = await app.evaluate(({ BrowserWindow }, id) => { const win = BrowserWindow.fromId(id); return win ? { loading: win.webContents.isLoading() } : null; }, host.id).catch(() => null);
  host.note = host.page ? "" : `not loaded after ${Date.now() - ref} ms: webContents.isLoading() ${String(state?.loading)}, Playwright reports no page for it, Chromium holds ${chromiumConnections(port)} connections to the daemon, ${net.streamsOpen().length} streams and ${net.heldTurns().length} held turn POSTs are open in the other windows`;
  const own = host.page ? `${waiting.length} request(s) of the window still without a response${waiting.length ? `: ${waiting.join("; ")}` : ""}` : "no page reported for the window, so its own document is not loaded";
  return `${what}: ${misses.join("; ")} within ${BOOT_BOUND} ms; ${own}; Chromium connections to the daemon ${chromiumConnections(port)}`;
}

/** The run opens window `no`, and times its boot from main's WINDOW_OPENED. */
async function bootNew(app: ElectronApplication, launch: Launch, shots: string, no: number): Promise<Win> {
  const { host, openedAt } = await openWindow(app, launch, no);
  wins.push(host);
  host.booted = await steps.step(`w${no} first paint and boot loaders within ${BOOT_BOUND} ms of WINDOW_OPENED`, BOOT_BOUND, () => measureBoot(app, launch, host, `w${no} open`, openedAt, 0, join(shots, `window-${no}-boot.png`)));
  return host;
}

/** Reloads the window through the call main makes on a crash or an unresponsive window, and times its boot; then pane 1
 *  attaches its session again, as a person reopens the pane. */
async function reload(app: ElectronApplication, launch: Launch, host: Win, shots: string): Promise<void> {
  const before = bootedWalls(launch, host).length;
  const ref = Date.now();
  await app.evaluate(({ BrowserWindow }, id) => { BrowserWindow.fromId(id)?.webContents.reload(); }, host.id);
  const up = await steps.step(`w${host.no} reload: WINDOW_BOOTED and boot loaders within ${BOOT_BOUND} ms`, BOOT_BOUND, () => measureBoot(app, launch, host, `w${host.no} reload`, ref, before, join(shots, `window-${host.no}-reload.png`)));
  if (!up || !isDrawn(host)) return;
  await steps.step(`w${host.no} reload: pane 1 attaches again`, ATTACH_BOUND, async () => {
    await waitForApp(host.page);
    await startAttach(host.page, 1, host.sessions[0]);
    await until("pane 1 connected", ATTACH_BOUND, () => paneState(host.page, 1), (state) => state?.sessionId === host.sessions[0] && state.connection === String(PaneDrawnConnection.CONNECTED));
  });
}

/** Window `host`'s sessions: one per pane, the first in a workspace for the editor, and one more for the extra turn. They are
 *  made through the daemon from this process, outside every window's pool. */
async function createSessions(api: Session, host: Win): Promise<void> {
  const roots = [editorWorkspace(`w${host.no}`), ...Array.from({ length: PANES - 1 }, (_, index) => smallWorkspace(`w${host.no}p${index + 2}`))];
  host.sessions = await Promise.all(roots.map((root, index) => createSession(api, `windows-w${host.no}-p${index + 1}`, root, true)));
  host.sessions.forEach((id, index) => owner.set(id, { win: host.no, pane: index + 1 }));
  host.extra = await createSession(api, `windows-w${host.no}-extra`, smallWorkspace(`w${host.no}extra`), false);
  owner.set(host.extra, { win: host.no, pane: PANES + 1 });
}

/** Window `no`'s workspace folder, as its first pane's controller reports it. */
async function workspaceOf(host: Drawn): Promise<string> {
  const state = await paneState(host.page, 1);
  if (!state?.workspacePath) throw new Error(`w${host.no} pane 1 has no workspace`);
  return state.workspacePath;
}

// ── closing one window ────────────────────────────────────────────────────────────────────────────

/** Counts of the file watch for one session: opened and closed. The service host reports them and main writes them (`main.jsonl`, sprint 712); the daemon's own watch writes them in
 *  `server.jsonl`: both files are read. */
function watchCounts(launch: Launch, session: string): { opened: number; closed: number } {
  const mine = fileServiceRecords(launch, [Signal.FILES_WATCH_OPENED, Signal.FILES_WATCH_CLOSED]).filter((record) => record.payload.session_id === session);
  return { opened: mine.filter((record) => record.name === String(Signal.FILES_WATCH_OPENED)).length, closed: mine.filter((record) => record.name === String(Signal.FILES_WATCH_CLOSED)).length };
}

/** Closes window `target` and counts the streams and connections before and after. Holds when, within
 *  CLOSE_BOUND, Chromium holds no more connections to the daemon than the other windows' requests in flight or
 *  queued can account for: the closed window's streams are not still open. */
async function closeOne(launch: Launch, target: Drawn): Promise<void> {
  const others = wins.filter((host) => host !== target);
  const open = (list: Win[]) => list.map((host) => `w${host.no} ${net.streamsOpen(host.no).length}`).join(", ");
  const beforeStreams = net.streamsOpen().length;
  const beforeLine = `w${target.no} ${net.streamsOpen(target.no).length}, ${open(others)}`;
  const beforeConns = chromiumConnections(port);
  const watchBefore = watchCounts(launch, target.sessions[0]);
  const accountable = () => net.tracked.filter((entry) => entry.tEnd === null && entry.win !== target.no && !(wins.find((host) => host.no === entry.win)?.page?.isClosed())).length;
  const closedAt = Date.now();
  await target.bw.evaluate((handle) => { (handle as unknown as { close(): void }).close(); });
  await until(`w${target.no} closed`, CLOSE_BOUND, () => Promise.resolve(target.page.isClosed()), (closed) => closed);
  net.markClosed(target.no);
  let conns = chromiumConnections(port);
  let waited = Date.now() - closedAt;
  const settled = await until("Chromium's connections to the daemon within what the other windows account for", CLOSE_BOUND, () => { conns = chromiumConnections(port); waited = Date.now() - closedAt; return Promise.resolve(conns); }, (count) => count <= accountable())
    .then(() => true, () => false);
  const watchAfter = watchCounts(launch, target.sessions[0]);
  console.log(`four_windows_load: closing w${target.no}: streams open before: ${beforeLine}, total ${beforeStreams}; after (other windows): ${open(others)}, total ${net.streamsOpen().length}`);
  console.log(`four_windows_load: closing w${target.no}: Chromium connections to the daemon before ${beforeConns}, after ${conns} (${waited} ms after the close; the other windows' unfinished requests: ${accountable()}); its editor session's watch stream: opened ${watchBefore.opened} closed ${watchBefore.closed} before, opened ${watchAfter.opened} closed ${watchAfter.closed} after`);
  if (!settled) throw new Error(`${conns} Chromium connections to the daemon ${CLOSE_BOUND} ms after w${target.no} closed; the other windows account for at most ${accountable()}`);
}

// ── the run's trace ───────────────────────────────────────────────────────────────────────────────

function printTrace(launch: Launch): void {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  const names = (file: string) => {
    // A window that never loaded its page wrote no file.
    try { return readFileSync(join(traces, boot, file), "utf8").split("\n").filter(Boolean).map((line) => (JSON.parse(line) as { name: string }).name); } catch { return []; }
  };
  const count = (list: string[], tag: Signal) => list.filter((name) => name === String(tag)).length;
  const bootedCounts = wins.map((host) => `w${host.no} ${count(names(`window-${host.id}.jsonl`), Signal.WINDOW_BOOTED)}`).join(", ");
  const attached = wins.map((host) => `w${host.no} (id ${host.id}) ${count(names(`window-${host.id}.jsonl`), Signal.STREAM_ATTACHED)}`).join(", ");
  const main = names("main.jsonl");
  const server = fileServiceRecords(launch, [Signal.FILES_LISTED, Signal.FILE_READ, Signal.FILES_SEARCHED, Signal.FILE_WRITTEN, Signal.FILE_LINES_READ, Signal.FILE_BYTES_READ, Signal.FILES_WATCH_OPENED, Signal.FILES_WATCH_CLOSED]).map((record) => record.name);
  const quits = count(main, Signal.APP_QUIT_REQUESTED);
  console.log(`four_windows_load: trace — STREAM_ATTACHED ${attached}; WINDOW_BOOTED ${bootedCounts}; main: WINDOW_OPENED ${count(main, Signal.WINDOW_OPENED)}, WINDOW_CLOSED ${count(main, Signal.WINDOW_CLOSED)}, APP_QUIT_REQUESTED ${quits}`);
  console.log(`four_windows_load: trace — file service: FILES_LISTED ${count(server, Signal.FILES_LISTED)}, FILE_READ ${count(server, Signal.FILE_READ)}, FILES_SEARCHED ${count(server, Signal.FILES_SEARCHED)}, FILE_WRITTEN ${count(server, Signal.FILE_WRITTEN)}, FILE_LINES_READ ${count(server, Signal.FILE_LINES_READ)}, FILE_BYTES_READ ${count(server, Signal.FILE_BYTES_READ)}, FILES_WATCH_OPENED ${count(server, Signal.FILES_WATCH_OPENED)}, FILES_WATCH_CLOSED ${count(server, Signal.FILES_WATCH_CLOSED)}`);
  verdicts.push({ name: "APP_QUIT_REQUESTED recorded once", bound: 1, ms: 0, ok: quits === 1, why: `main.jsonl holds ${quits} APP_QUIT_REQUESTED`, streams: "" });
  verdicts.push({ name: `WINDOW_OPENED recorded ${WINDOWS} times`, bound: WINDOWS, ms: 0, ok: count(main, Signal.WINDOW_OPENED) === WINDOWS, why: `main.jsonl holds ${count(main, Signal.WINDOW_OPENED)} WINDOW_OPENED`, streams: "" });
}

/** The exit code and what is printed for it. `pending` is what was without a response at the end; each missed step also holds
 *  what was without a response when it missed, read then, since a later step (the reload, the close) ends some of them. */
function verdict(pending: string[], endStreams: string): number {
  const missed = verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(`four_windows_load: ok — ${WINDOWS} window(s) of ${PANES} streaming panes, turns started from the ${TURNS} (peak ${net.peakTotal} streams open in all), each window up within ${BOOT_BOUND} ms, each editor read, searched, saved and watched, the extra session replied, the last window reloaded, quit in ${verdicts.find((entry) => entry.name === "quit")?.ms} ms`);
    return 0;
  }
  // A request seen pending at several steps is one request: keep its last reading, which has the greatest age.
  const byRequest = new Map<string, string>();
  for (const line of [...missed.flatMap((entry) => entry.pending ?? []), ...pending]) byRequest.set(line.split(", pending ")[0], line);
  const waiting = [...byRequest.values()];
  const budget = waiting.length > 0 && missed.some((entry) => entry.name !== "quit");
  console.error(`four_windows_load: FAIL (${budget ? "budget" : "not the budget"}) — ${missed.length} step(s) missed; turns started from the ${TURNS}; ${endStreams}; ${waiting.length} request(s) pending (${pending.length} at the end)`);
  for (const line of waiting.slice(0, MAX_PENDING_LINES)) console.error(`  pending: ${line}`);
  if (waiting.length > MAX_PENDING_LINES) console.error(`  pending: and ${waiting.length - MAX_PENDING_LINES} more`);
  for (const entry of missed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}`);
  return budget ? 1 : 2;
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  let api: Session | null = null;
  for (let no = 1; no <= WINDOWS; no++) {
    const host = await bootNew(app, launch, shots, no);
    if (no === 1) {
      if (!host.booted) throw new Error("window 1 did not boot; nothing can be measured");
      api = sessionApi(origin);
    }
    if (!host.booted || !host.page) {
      console.log(`four_windows_load: w${no} did not boot in time; it takes no panes, and the windows after it open under the same streams`);
      continue;
    }
    const drawn = await ready(app, host, shots);
    await createSessions(api as Session, drawn);
    await startStreams(drawn.page, api as Session, steps, drawn.sessions, `w${drawn.no} `, TURNS);
    console.log(`four_windows_load: w${no} holds ${drawn.sessions.length} streaming panes; ${streamLine()} (peak ${net.peakTotal}); turn POSTs held ${net.heldTurns().length}; Chromium connections to the daemon ${chromiumConnections(port)}`);
  }
  const up = wins.filter(isDrawn);
  console.log(`four_windows_load: ${up.length} of ${WINDOWS} window(s) booted within ${BOOT_BOUND} ms; ${PANES} session panes each; ${streamLine()} (peak ${net.peakTotal}); turn POSTs held ${net.heldTurns().length}; Chromium connections to the daemon ${chromiumConnections(port)}`);
  await Promise.all(up.map((host) => host.page.screenshot({ path: join(shots, `window-${host.no}-panes.png`) })));

  const spaces = await Promise.all(up.map((host) => workspaceOf(host).catch(() => "")));
  await Promise.all(up.map((host, index) => exercise(host.ctx, { root: spaces[index], session: host.sessions[0], pane: 1, label: `w${host.no}` })));
  console.log(`four_windows_load: after the editors ${streamLine()} (peak ${net.peakTotal}); Chromium connections to the daemon ${chromiumConnections(port)}`);

  const last = up[up.length - 1];
  await extraSession(last.page, steps, last.extra as string, PANES + 1, `w${last.no} `);
  await Promise.all(up.map((host) => host.page.screenshot({ path: join(shots, `window-${host.no}-end.png`) })));

  // The last window of the run, which the other windows' streams and held turns surround.
  await reload(app, launch, wins[wins.length - 1], shots);

  const closing = up.find((host) => host.no >= 2);
  if (closing) await steps.step(`close w${closing.no} releases its streams`, CLOSE_BOUND, () => closeOne(launch, closing));
  else console.log("four_windows_load: no second window came up: the close step is skipped");
  const pending = pendingNames();
  const held = net.heldTurns();
  const endStreams = streamLine();
  const peaks = wins.map((host) => `w${host.no} ${net.peakByWindow.get(host.no) ?? 0}`).join(", ");
  console.log(`four_windows_load: at the end ${endStreams}; peak streams open: ${peaks}; total ${net.peakTotal}; turn POSTs held ${held.length} (answered when the turn parks)`);
  for (const entry of net.streamsOpen()) console.log(`  stream open: ${whose(entry)} ${entry.path}`);
  printQueueTimes();
  // Before the quit, while the requests can still answer (sprint 707); the pending list above is the gate's own, read before the reload and the close.
  await reportTracker("four_windows_load", net, steps, wins.filter((host) => host.page !== null).map((host) => host.no), plant);
  await quit(app, launch, steps, QUIT_BOUND, "four_windows_load");
  printTrace(launch);
  printVerdicts();
  return verdict(pending, endStreams);
}

async function main(): Promise<void> {
  if (!Number.isInteger(WINDOWS) || WINDOWS < 1) throw new Error(`WINDOWS=${String(process.env.WINDOWS)}: one window at least`);
  if (TURNS !== "node" && TURNS !== "window") throw new Error(`WINDOW_TURNS=${String(process.env.WINDOW_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1) throw new Error(`PANES=${String(process.env.PANES)}: one session pane at least, the editor's`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-664-${stamp}-${WINDOWS}x${PANES}`);
  mkdirSync(shots, { recursive: true });
  const launch = launchArgs();
  plant = plantHang(launch);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`four_windows_load: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
  } finally {
    await app.close().catch(() => undefined);
    plant?.stop();
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
