// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The four-windows load gate (sprint 664; connection-architecture refactor, stage 1). Every window shares one
// network session: electron/main.ts creates each BrowserWindow with no `partition`, so Chromium's limit of six
// connections per origin is one pool for all windows together, not one per window. No other gate runs more than
// one window under load; new_window.ts and electron_security.ts open a second window and do nothing in it. This
// gate runs the shape the app is used in: WINDOWS windows (default 4), each with PANES session panes (default 3)
// attached to sessions whose turns stream, and the editor open on a workspace of its own in the first pane.
//
// What it drives. Window opening: File > New Window (menu-new-window) per window. In every window, the streams
// of lib/window_load.ts (a bash that prints a line every 0.2 s for five minutes), then in every window AT ONCE
// what a person does in the editor (the same run card 657's gate makes in one window): list the tree, open a
// file, type and save it, open and scroll a 100,000-line file, read a lines page and a bytes page, let the file
// watch fire, search. Then one more session in a new pane of the last window takes a turn (a pane whose turn is
// streaming cannot take another). Then window 2 closes, and the streams open before and after are counted. Then
// the app quits as ⌘Q does (app.quit(), the call 657 times).
//
// Bounds, each with the request named on failure: every editor read and search settles in 5 s; each save lands
// on disk in 5 s; a watch change shows in its window's tree in 2 s; the new turn's reply streams into its pane in
// 10 s; closing a window leaves no connection beyond what the other windows account for in 3 s; the quit takes
// at most 3 s. Card 658's baseline for ⌘Q is not built; the bound is the 3000 ms card 657 uses (its header puts
// the design review's baseline near 1 s).
//
// How it reads the network: Playwright's request, response, finished and failed events for each window, which
// fire in the renderer before Chromium's per-origin queue, so a request held in the queue is a request with no
// response (lib/window_load.ts Network). Each request keeps the streams open in its window and in all windows at
// the moment it was sent. Chromium's own connections to the daemon are counted from the operating system
// (lsof) at the points the report names. A failed run names the requests still without a response, by window
// and pane (the pane is the one whose session the request's path names; a request with no session in its path is
// the window's own), with their age. A step that fails with no request pending is a different failure: exit 2.
// The budget's failure is exit 1. A pass is exit 0.
//
// Today it exits 1 with four windows of three panes: twelve streams compete for six connections. With
// WINDOWS=1 PANES=2 it exits 0. It joins gates:electron at milestone 1, when the renderer holds no long-lived
// socket. One screenshot per window is written when the window's search has settled (editor open), and one when
// the run ends. SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type JSHandle, type Page } from "playwright";
import { Signal } from "../../web/vm/signals.gen";
import { launchArgs, waitForApp, type Launch } from "./lib/electron";
import {
  QUIT_BOUND, Network, Steps, chromiumConnections, createSession, editorWorkspace, exercise, extraSession, paneState, quit,
  sessionApi, smallWorkspace, startStreams, until, type Ctx, type Session,
} from "./lib/window_load";

const WINDOWS = Number(process.env.WINDOWS ?? 4);
const PANES = Number(process.env.PANES ?? 3);
const CLOSE_BOUND = 3_000;
const TOP_SLOWEST = 20;

interface Win {
  no: number;
  /** The BrowserWindow id main gave it: the number in the window's trace file name. */
  id: number;
  page: Page;
  bw: JSHandle;
  ctx: Ctx;
  sessions: string[];
  extra: string | null;
}

const net = new Network();
const steps = new Steps(() => streamLine());
const verdicts = steps.verdicts;
const wins: Win[] = [];
const owner = new Map<string, { win: number; pane: number }>();
let port = "";

// ── what the report says ──────────────────────────────────────────────────────────────────────────

/** Streams open now, per window and in total, as one line. */
function streamLine(): string {
  const per = wins.filter((host) => !host.page.isClosed()).map((host) => `w${host.no} ${net.streamsOpen(host.no).length}`).join(", ");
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

async function adopt(app: ElectronApplication, page: Page, no: number, shots: string): Promise<Win> {
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  await bw.evaluate((handle) => (handle as unknown as { setContentSize(width: number, height: number): void }).setContentSize(1512, 945));
  const id = await bw.evaluate((handle) => (handle as unknown as { id: number }).id);
  net.watch(page, new URL(page.url()).origin, no);
  // File > Save is a native accelerator that reaches the window main calls current, which is the last window made while
  // no window has the focus (a gate's windows take none). Each window's save is main's own send, aimed at this one:
  // `win.webContents.send("menu:save")`, the line electron/menu.ts runs for that item.
  const save = () => bw.evaluate((handle) => { (handle as unknown as { webContents: { send(channel: string, payload: unknown): void } }).webContents.send("menu:save", null); });
  const shot = async () => { await page.screenshot({ path: join(shots, `window-${no}-measured.png`) }); };
  return { no, id, page, bw, ctx: { win: page, net, steps, save, shot }, sessions: [], extra: null };
}

/** Window 1 is the one the app opened; each other window is File > New Window, as a person makes it. */
async function openWindows(app: ElectronApplication, shots: string): Promise<void> {
  const first = await app.firstWindow({ timeout: 30_000 });
  wins.push(await adopt(app, first, 1, shots));
  for (let no = 2; no <= WINDOWS; no++) {
    const [page] = await Promise.all([
      app.waitForEvent("window", { timeout: 20_000 }),
      app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-new-window")?.click(); }),
    ]);
    wins.push(await adopt(app, page, no, shots));
  }
}

async function createSessions(api: Session): Promise<void> {
  const made = wins.map(async (host) => {
    const roots = [editorWorkspace(`w${host.no}`), ...Array.from({ length: PANES - 1 }, (_, index) => smallWorkspace(`w${host.no}p${index + 2}`))];
    host.sessions = await Promise.all(roots.map((root, index) => createSession(api, `windows-w${host.no}-p${index + 1}`, root, true)));
    host.sessions.forEach((id, index) => owner.set(id, { win: host.no, pane: index + 1 }));
  });
  await Promise.all(made);
  const last = wins[wins.length - 1];
  last.extra = await createSession(api, "windows-extra", smallWorkspace("extra"), false);
  owner.set(last.extra, { win: last.no, pane: PANES + 1 });
}

/** Window `no`'s workspace folder, as its first pane's controller reports it. */
async function workspaceOf(host: Win): Promise<string> {
  const state = await paneState(host.page, 1);
  if (!state?.workspacePath) throw new Error(`w${host.no} pane 1 has no workspace`);
  return state.workspacePath;
}

// ── closing one window ────────────────────────────────────────────────────────────────────────────

/** Counts of the daemon's watch stream for one session: opened and closed, from server.jsonl. */
function watchCounts(launch: Launch, session: string): { opened: number; closed: number } {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  let opened = 0;
  let closed = 0;
  for (const line of readFileSync(join(traces, boot, "server.jsonl"), "utf8").split("\n")) {
    if (!line) continue;
    const record = JSON.parse(line) as { name: string; payload?: { session_id?: string } };
    if (record.payload?.session_id !== session) continue;
    if (record.name === String(Signal.FILES_WATCH_OPENED)) opened++;
    if (record.name === String(Signal.FILES_WATCH_CLOSED)) closed++;
  }
  return { opened, closed };
}

/** Closes window `target` and counts the streams and connections before and after. Holds when, within
 *  CLOSE_BOUND, Chromium holds no more connections to the daemon than the other windows' requests in flight or
 *  queued can account for: the closed window's streams are not still open. */
async function closeOne(launch: Launch, target: Win): Promise<void> {
  const others = wins.filter((host) => host !== target);
  const open = (list: Win[]) => list.map((host) => `w${host.no} ${net.streamsOpen(host.no).length}`).join(", ");
  const beforeStreams = net.streamsOpen().length;
  const beforeLine = `w${target.no} ${net.streamsOpen(target.no).length}, ${open(others)}`;
  const beforeConns = chromiumConnections(port);
  const watchBefore = watchCounts(launch, target.sessions[0]);
  const accountable = () => net.tracked.filter((entry) => entry.tEnd === null && entry.win !== target.no && !(wins.find((host) => host.no === entry.win)?.page.isClosed())).length;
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
  const names = (file: string) => readFileSync(join(traces, boot, file), "utf8").split("\n").filter(Boolean).map((line) => (JSON.parse(line) as { name: string }).name);
  const count = (list: string[], tag: Signal) => list.filter((name) => name === String(tag)).length;
  const attached = wins.map((host) => `w${host.no} (id ${host.id}) ${count(names(`window-${host.id}.jsonl`), Signal.STREAM_ATTACHED)}`).join(", ");
  const main = names("main.jsonl");
  const server = names("server.jsonl");
  const quits = count(main, Signal.APP_QUIT_REQUESTED);
  console.log(`four_windows_load: trace — STREAM_ATTACHED ${attached}; main: WINDOW_OPENED ${count(main, Signal.WINDOW_OPENED)}, WINDOW_CLOSED ${count(main, Signal.WINDOW_CLOSED)}, APP_QUIT_REQUESTED ${quits}`);
  console.log(`four_windows_load: trace — server: FILES_LISTED ${count(server, Signal.FILES_LISTED)}, FILE_READ ${count(server, Signal.FILE_READ)}, FILES_SEARCHED ${count(server, Signal.FILES_SEARCHED)}, FILE_WRITTEN ${count(server, Signal.FILE_WRITTEN)}, FILE_LINES_READ ${count(server, Signal.FILE_LINES_READ)}, FILE_BYTES_READ ${count(server, Signal.FILE_BYTES_READ)}, FILES_WATCH_OPENED ${count(server, Signal.FILES_WATCH_OPENED)}, FILES_WATCH_CLOSED ${count(server, Signal.FILES_WATCH_CLOSED)}`);
  verdicts.push({ name: "APP_QUIT_REQUESTED recorded once", bound: 1, ms: 0, ok: quits === 1, why: `main.jsonl holds ${quits} APP_QUIT_REQUESTED`, streams: "" });
  verdicts.push({ name: `WINDOW_OPENED recorded ${WINDOWS} times`, bound: WINDOWS, ms: 0, ok: count(main, Signal.WINDOW_OPENED) === WINDOWS, why: `main.jsonl holds ${count(main, Signal.WINDOW_OPENED)} WINDOW_OPENED`, streams: "" });
}

/** The exit code and what is printed for it. The pending list is read before the quit changes it. */
function verdict(pending: string[], endStreams: string): number {
  const missed = verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(`four_windows_load: ok — ${WINDOWS} window(s) of ${PANES} streaming panes (peak ${net.peakTotal} streams open in all), each editor read, searched, saved and watched, the extra session replied, quit in ${verdicts.find((entry) => entry.name === "quit")?.ms} ms`);
    return 0;
  }
  const budget = pending.length > 0 && missed.some((entry) => entry.name !== "quit");
  console.error(`four_windows_load: FAIL (${budget ? "budget" : "not the budget"}) — ${missed.length} step(s) missed; ${endStreams}; ${pending.length} request(s) pending`);
  for (const line of pending) console.error(`  pending: ${line}`);
  for (const entry of missed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}`);
  return budget ? 1 : 2;
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  await openWindows(app, shots);
  port = new URL(wins[0].page.url()).port;
  const api = sessionApi(new URL(wins[0].page.url()).origin);
  await createSessions(api);

  await Promise.all(wins.map((host) => startStreams(host.page, api, steps, host.sessions, `w${host.no} `)));
  console.log(`four_windows_load: ${WINDOWS} window(s) of ${PANES} session panes; before the editors ${streamLine()} (peak ${net.peakTotal}); Chromium connections to the daemon ${chromiumConnections(port)}`);
  await Promise.all(wins.map((host) => host.page.screenshot({ path: join(shots, `window-${host.no}-panes.png`) })));

  const spaces = await Promise.all(wins.map((host) => workspaceOf(host).catch(() => "")));
  await Promise.all(wins.map((host, index) => exercise(host.ctx, { root: spaces[index], session: host.sessions[0], pane: 1, label: `w${host.no}` })));
  console.log(`four_windows_load: after the editors ${streamLine()} (peak ${net.peakTotal}); Chromium connections to the daemon ${chromiumConnections(port)}`);

  const last = wins[wins.length - 1];
  await extraSession(last.page, steps, last.extra as string, PANES + 1, `w${last.no} `);
  await Promise.all(wins.map((host) => host.page.screenshot({ path: join(shots, `window-${host.no}-end.png`) })));

  if (WINDOWS >= 2) await steps.step(`close w2 releases its streams`, CLOSE_BOUND, () => closeOne(launch, wins[1]));
  else console.log("four_windows_load: one window: the close step is skipped, closing it would end the run's windows");

  const pending = net.pendingNow().map((entry) => `${whose(entry)}: ${entry.method} ${entry.path} (${entry.type}), pending ${Date.now() - entry.t0} ms; streams open when sent: window ${entry.streamsInWindow}, total ${entry.streamsTotal}`);
  const endStreams = streamLine();
  const peaks = wins.map((host) => `w${host.no} ${net.peakByWindow.get(host.no) ?? 0}`).join(", ");
  console.log(`four_windows_load: at the end ${endStreams}; peak streams open: ${peaks}; total ${net.peakTotal}`);
  for (const entry of net.streamsOpen()) console.log(`  stream open: ${whose(entry)} ${entry.path}`);
  printQueueTimes();
  await quit(app, launch, steps, QUIT_BOUND, "four_windows_load");
  printTrace(launch);
  printVerdicts();
  return verdict(pending, endStreams);
}

async function main(): Promise<void> {
  if (!Number.isInteger(WINDOWS) || WINDOWS < 1) throw new Error(`WINDOWS=${String(process.env.WINDOWS)}: one window at least`);
  if (!Number.isInteger(PANES) || PANES < 1) throw new Error(`PANES=${String(process.env.PANES)}: one session pane at least, the editor's`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-664-${stamp}-${WINDOWS}x${PANES}`);
  mkdirSync(shots, { recursive: true });
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`four_windows_load: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
