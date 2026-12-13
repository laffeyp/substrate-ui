// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The four-windows load gate (sprint 664; connection-architecture refactor, stage 1). Every window
// shares one network session: electron/main.ts creates each BrowserWindow with no `partition`, so
// Chromium's limit of six connections per origin is one pool for all windows together, not one per
// window. No other gate runs more than one window under load; new_window.ts and
// electron_security.ts open a second window and do nothing in it. This gate runs the shape the app
// is used in: WINDOWS windows (default 4), each with PANES session panes (default 3) attached to
// sessions whose turns stream, and the editor open on a workspace of its own in the first pane.
//
// What it drives (round 2 of the card adds the window's own load, a reload and the window's own
// turns). The windows open one at a time, File > New Window (menu-new-window) per window, each
// after the earlier ones hold their streams. Each window is timed from main's WINDOW_OPENED to its
// own WINDOW_BOOTED and to its four boot loaders settled (/api/models, /api/session,
// /api/workspaces, /api/bundles: web/reveal.ts), both within 5 s: the page, its module script and
// its stylesheet come from the daemon's origin and queue in the pool the earlier windows' streams
// fill (inventory rows M02, P01), which no gate that watches /api/ alone can see. In each window
// the streams of library/streaming_sessions.ts (a bash that prints a line every 0.2 s for five
// minutes) start from the pane's input bar (the `window` turn mode card 657 round 2 added), so each
// running turn's held POST /turn sits in the pool beside its stream: twelve streams plus twelve
// held requests, not twelve streams alone. Then in every window AT ONCE what a person does in the
// editor (the same run card 657's gate makes in one window): list the tree, open a file, type and
// save it, open and scroll a 100,000-line file, read a lines page and a bytes page, let the file
// watch fire, search. Then one more session in a new pane of the last window that came up takes a
// turn (a pane whose turn is streaming cannot take another). Then the last window is reloaded
// through webContents.reload(), the call main makes on the crash and unresponsive-window recoveries
// (electron/main.ts:791, :826), timed to its WINDOW_BOOTED and loaders again (5 s), and its pane 1
// attaches again (10 s, card 657's attach bound). Then window 2 closes, and the streams open before
// and after are counted. Then the app quits as ⌘Q does (app.quit(), the call 657 times).
//
// Bounds, each with the request named on failure: a window's first paint and boot loaders settle in
// 5 s from WINDOW_OPENED; every editor read and search settles in 5 s; each save lands on disk in 5
// s; a watch change shows in its window's tree in 2 s; the new turn's reply streams into its pane
// in 10 s; the reload boots in 5 s and the pane attaches in 10 s; closing a window leaves no
// connection beyond what the other windows account for in 3 s; the quit takes at most 3 s. Card
// 658's baseline for ⌘Q is not built; the bound is the 3000 ms card 657 uses (its header puts the
// design review's baseline near 1 s). WINDOW_REOPENED is not asserted: main writes it only inside
// the recovery dialogs' handlers, not for a reload made by the call alone.
//
// How it reads the requests: Playwright's request, response, finished and failed events for each
// window, which fire in the renderer before Chromium's per-origin queue, so a request held in the
// queue is a request with no response, and, since sprint 695, the client boundary of each window
// (library/request_tracker.ts `Network.watchClient`): the panes' requests and streams and the
// window link's requests, which run in the window's host and which Chromium never sees. The four
// boot loaders are read from the controller's own signals (SESSIONS_LOADED and the others, written
// when the answer is handled) and, in a window whose tracker was in place before they ran, from the
// client boundary; the page's resource timing, which the gate read before, no longer carries them.
// Each request keeps the streams open in its window and in all windows at the moment it was sent.
// Chromium's own connections to the daemon are counted from the operating system (lsof) at the
// points the report names. A failed run names the requests still without a response, by window and
// pane (the pane is the one whose session the request's path names; a request with no session in
// its path is the window's own), with their age. A step that fails with no request pending is a
// different failure: exit 2. The budget's failure is exit 1. A pass is exit 0.
//
// WINDOW_TURNS=node (default) starts each streaming turn from this process, as round 1 did, so the
// turn's POST is outside every window's pool; WINDOW_TURNS=window starts it from the pane's input
// bar, as card 657's BUDGET_TURNS=window does, so each running turn's POST /turn is held beside its
// stream. Both modes exit 0 at four windows of three panes (2026-12-12, load average 15 to 19):
// every window boots in 77 to 85 ms with its loaders settled in 112 ms, twelve streams (peak 20
// with the editors' watch streams) and, in window mode, twelve held turn POSTs are open at once,
// the slowest answered request waits 84 ms, and the quit takes 1.2 s. The renderer holds no socket
// of its own: the panes' clients and the file watches go through the window host, so the six
// connections per origin that Chromium allows serve only the page load. Milestone 1 requires both
// modes, and both run in gates:electron. One screenshot per window is written when its boot
// is measured, one when its search has settled (editor open), and one when the run ends.
// SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  _electron as electron,
  type ElectronApplication,
  type JSHandle,
  type Page,
} from "playwright";
import { launchArgs, type Launch } from "../library/launch";
import { openedWindows, fileServiceRecords } from "../library/trace_reading";
import { waitForApp } from "../library/window_reading";
import { daemonAt } from "../library/daemon_client";
import { watchDaemon } from "../library/daemon_relay";
import type { HangPlant } from "../library/daemon_relay_contract";
import { editorWorkspace, exercise, type Ctx } from "../library/editor_load_exercise";
import { QUIT_BOUND, quit } from "../library/main_process_driving";
import { paneState, startAttach } from "../library/pane_driving";
import { chromiumConnections } from "../library/process_lookup";
import { Network, reportTracker } from "../library/request_tracker";
import { Steps, pollUntil } from "../library/step_verdicts";
import {
  ATTACH_BOUND,
  createSession,
  extraSession,
  smallWorkspace,
  startStreams,
  type Session,
  type TurnStart,
} from "../library/streaming_sessions";
import { PaneDrawnConnection, Signal } from "../../web/vocabulary/signals.gen";
import { FourWindowsReport } from "./four_windows_report";
import {
  BOOT_BOUND,
  bootedWalls,
  measureBoot,
  type BootProbe,
  type BootWindow,
} from "./window_boot_measure";

const WINDOWS = Number(process.env.WINDOWS ?? 4);
const PANES = Number(process.env.PANES ?? 3);
/** Who starts the streaming turns (library/streaming_sessions.ts TurnStart), as card 657's
 *  BUDGET_TURNS does: `node` this process, so the turn's POST is outside every window's pool (round
 *  1); `window` each pane's input bar, so the POST stays held beside the pane's stream until the
 *  turn parks (inventory row C17). Milestone 1 requires both. */
const TURNS = (process.env.WINDOW_TURNS ?? "node") as TurnStart;
const CLOSE_BOUND = 3_000;

interface Win extends BootWindow {
  bw: JSHandle | null;
  ctx: Ctx | null;
  sessions: string[];
  extra: string | null;
  /** WINDOW_BOOTED and the four boot loaders came within BOOT_BOUND, so the window can be driven.
   */
  booted: boolean;
}

/** A window that is booted and drawn: the gate can act in it. */
type Drawn = Win & { page: Page; bw: JSHandle; ctx: Ctx };
const isDrawn = (host: Win): host is Drawn =>
  host.booted && host.page !== null && host.bw !== null && host.ctx !== null;

const net = new Network();
let plant: HangPlant | null = null;
const wins: Win[] = [];
const owner = new Map<string, { win: number; pane: number }>();
let port = "";
let origin = "";
const report = new FourWindowsReport(net, wins, owner, {
  windows: WINDOWS,
  panes: PANES,
  turns: TURNS,
});
const steps = new Steps(
  () => report.streamLine(),
  () => report.pendingNames(),
);
const verdicts = steps.verdicts;
const probe: BootProbe = { net, port: () => port, streamLine: () => report.streamLine() };

// ── the windows
// ───────────────────────────────────────────────────────────────────────────────────

/** Starts reading a window's network. Called at once from the `window` event: the page's own load
 *  is what card 664 round 2 measures, so no listener may wait for the page to be drawn. */
function watchWindow(page: Page, no: number): void {
  net.watch(page, origin, no);
  void net.watchClient(page, no).catch(() => undefined);
}

/** The windows File > New Window has made whose page Playwright has not reported yet, oldest first.
 */
const awaitingPage: Win[] = [];

/** One handler for every window after the first: the page's network is read from its creation.
 *  Pages arrive in the order the windows were made, which the id check in `ready` confirms for a
 *  window that boots. */
function onWindow(page: Page): void {
  const host = awaitingPage.shift();
  if (!host) return;
  host.page = page;
  watchWindow(page, host.no);
}

/** The window is drawn: its handles, its content size set, and `window.__vm` there. `ctx` is how
 * the shared drivers act in it. */
async function ready(app: ElectronApplication, host: Win, shots: string): Promise<Drawn> {
  const page = host.page as Page;
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  const id = await bw.evaluate((handle) => (handle as unknown as { id: number }).id);
  if (id !== host.id)
    throw new Error(
      `w${host.no} is BrowserWindow ${host.id} in main's trace and ${id} in Playwright: the windows' pages did not come in the order the windows were made`,
    );
  await bw.evaluate((handle) =>
    (handle as unknown as { setContentSize(width: number, height: number): void }).setContentSize(
      1512,
      945,
    ),
  );
  // File > Save is a native accelerator that reaches the window main calls current, which is the
  // last window made while no window has the focus (a gate's windows take none). Each window's save
  // is main's own send, aimed at this one: `win.webContents.send("menu:save")`, the line
  // electron/menu.ts runs for that item.
  const save = () =>
    bw.evaluate((handle) => {
      (
        handle as unknown as { webContents: { send(channel: string, payload: unknown): void } }
      ).webContents.send("menu:save", null);
    });
  const shot = async () => {
    await page.screenshot({ path: join(shots, `window-${host.no}-measured.png`) });
  };
  host.bw = bw;
  host.ctx = { win: page, net, steps, save, shot };
  return host as Drawn;
}

/** A new window: File > New Window, as a person makes it, with the listener for its page set first.
 *  Main's trace names it (WINDOW_OPENED, in the order the windows were made) before its page
 *  exists. Window 1 is the one the app opened. */
async function openWindow(
  app: ElectronApplication,
  launch: Launch,
  no: number,
): Promise<{ host: Win; openedAt: number }> {
  if (no === 1) {
    const first = await app.firstWindow({ timeout: 30_000 });
    await net.watchClient(first, 1);
    // Window 1 is created before the gate attaches, and its origin is not known before it is drawn;
    // its own boot is read from the trace and the page's resource timing, which hold what happened
    // before the listener.
    await waitForApp(first);
    origin = new URL(first.url()).origin;
    port = new URL(origin).port;
    watchWindow(first, 1);
    app.on("window", onWindow);
    const opened = await pollUntil(
      "window 1's WINDOW_OPENED in main.jsonl",
      5_000,
      () => Promise.resolve(openedWindows(launch)),
      (records) => records.length >= 1,
    );
    return {
      host: {
        no,
        id: opened[0].id,
        page: first,
        bw: null,
        ctx: null,
        sessions: [],
        extra: null,
        booted: false,
        note: "",
      },
      openedAt: opened[0].wall,
    };
  }
  const host: Win = {
    no,
    id: -1,
    page: null,
    bw: null,
    ctx: null,
    sessions: [],
    extra: null,
    booted: false,
    note: "",
  };
  awaitingPage.push(host);
  await app.evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById("menu-new-window")?.click();
  });
  const opened = await pollUntil(
    `w${no}'s WINDOW_OPENED in main.jsonl`,
    5_000,
    () => Promise.resolve(openedWindows(launch)),
    (records) => records.length >= no,
  );
  host.id = opened[no - 1].id;
  return { host, openedAt: opened[no - 1].wall };
}

/** The run opens window `no`, and times its boot from main's WINDOW_OPENED. */
async function bootNew(
  app: ElectronApplication,
  launch: Launch,
  shots: string,
  no: number,
): Promise<Win> {
  const { host, openedAt } = await openWindow(app, launch, no);
  wins.push(host);
  host.booted = await steps.step(
    `w${no} first paint and boot loaders within ${BOOT_BOUND} ms of WINDOW_OPENED`,
    BOOT_BOUND,
    () =>
      measureBoot(
        probe,
        app,
        launch,
        host,
        `w${no} open`,
        openedAt,
        0,
        join(shots, `window-${no}-boot.png`),
      ),
  );
  return host;
}

/** Reloads the window through the call main makes on a crash or an unresponsive window, and times
 *  its boot; then pane 1 attaches its session again, as a person reopens the pane. */
async function reload(
  app: ElectronApplication,
  launch: Launch,
  host: Win,
  shots: string,
): Promise<void> {
  const before = bootedWalls(launch, host).length;
  const ref = Date.now();
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.webContents.reload();
  }, host.id);
  const up = await steps.step(
    `w${host.no} reload: WINDOW_BOOTED and boot loaders within ${BOOT_BOUND} ms`,
    BOOT_BOUND,
    () =>
      measureBoot(
        probe,
        app,
        launch,
        host,
        `w${host.no} reload`,
        ref,
        before,
        join(shots, `window-${host.no}-reload.png`),
      ),
  );
  if (!up || !isDrawn(host)) return;
  await steps.step(`w${host.no} reload: pane 1 attaches again`, ATTACH_BOUND, async () => {
    await waitForApp(host.page);
    await startAttach(host.page, 1, host.sessions[0]);
    await pollUntil(
      "pane 1 connected",
      ATTACH_BOUND,
      () => paneState(host.page, 1),
      (state) =>
        state?.sessionId === host.sessions[0] &&
        state.connection === String(PaneDrawnConnection.CONNECTED),
    );
  });
}

/** Window `host`'s sessions: one per pane, the first in a workspace for the editor, and one more
 *  for the extra turn. They are made through the daemon from this process, outside every window's
 *  pool. */
async function createSessions(api: Session, host: Win): Promise<void> {
  const roots = [
    editorWorkspace(`w${host.no}`),
    ...Array.from({ length: PANES - 1 }, (_, index) => smallWorkspace(`w${host.no}p${index + 2}`)),
  ];
  host.sessions = await Promise.all(
    roots.map((root, index) => createSession(api, `windows-w${host.no}-p${index + 1}`, root, true)),
  );
  host.sessions.forEach((id, index) => owner.set(id, { win: host.no, pane: index + 1 }));
  host.extra = await createSession(
    api,
    `windows-w${host.no}-extra`,
    smallWorkspace(`w${host.no}extra`),
    false,
  );
  owner.set(host.extra, { win: host.no, pane: PANES + 1 });
}

/** Window `no`'s workspace folder, as its first pane's controller reports it. */
async function workspaceOf(host: Drawn): Promise<string> {
  const state = await paneState(host.page, 1);
  if (!state?.workspacePath) throw new Error(`w${host.no} pane 1 has no workspace`);
  return state.workspacePath;
}

// ── closing one window
// ────────────────────────────────────────────────────────────────────────────

/** Counts of the file watch for one session: opened and closed. The service host reports them and
 *  main writes them (`main.jsonl`, sprint 712); the daemon's own watch writes them in
 *  `server.jsonl`: both files are read. */
function watchCounts(launch: Launch, session: string): { opened: number; closed: number } {
  const mine = fileServiceRecords(launch, [
    Signal.FILES_WATCH_OPENED,
    Signal.FILES_WATCH_CLOSED,
  ]).filter((record) => record.payload.session_id === session);
  return {
    opened: mine.filter((record) => record.name === String(Signal.FILES_WATCH_OPENED)).length,
    closed: mine.filter((record) => record.name === String(Signal.FILES_WATCH_CLOSED)).length,
  };
}

/** Closes window `target` and counts the streams and connections before and after. Holds when,
 *  within CLOSE_BOUND, Chromium holds no more connections to the daemon than the other windows'
 *  requests in flight or queued can account for: the closed window's streams are not still open. */
async function closeOne(launch: Launch, target: Drawn): Promise<void> {
  const others = wins.filter((host) => host !== target);
  const open = (list: Win[]) =>
    list.map((host) => `w${host.no} ${net.streamsOpen(host.no).length}`).join(", ");
  const beforeStreams = net.streamsOpen().length;
  const beforeLine = `w${target.no} ${net.streamsOpen(target.no).length}, ${open(others)}`;
  const beforeConns = chromiumConnections(port);
  const watchBefore = watchCounts(launch, target.sessions[0]);
  const accountable = () =>
    net.tracked.filter(
      (entry) =>
        entry.tEnd === null &&
        entry.win !== target.no &&
        !wins.find((host) => host.no === entry.win)?.page?.isClosed(),
    ).length;
  const closedAt = Date.now();
  await target.bw.evaluate((handle) => {
    (handle as unknown as { close(): void }).close();
  });
  await pollUntil(
    `w${target.no} closed`,
    CLOSE_BOUND,
    () => Promise.resolve(target.page.isClosed()),
    (closed) => closed,
  );
  net.markClosed(target.no);
  let conns = chromiumConnections(port);
  let waited = Date.now() - closedAt;
  const settled = await pollUntil(
    "Chromium's connections to the daemon within what the other windows account for",
    CLOSE_BOUND,
    () => {
      conns = chromiumConnections(port);
      waited = Date.now() - closedAt;
      return Promise.resolve(conns);
    },
    (count) => count <= accountable(),
  ).then(
    () => true,
    () => false,
  );
  const watchAfter = watchCounts(launch, target.sessions[0]);
  console.log(
    `four_windows_load: closing w${target.no}: streams open before: ${beforeLine}, total ${beforeStreams}; after (other windows): ${open(others)}, total ${net.streamsOpen().length}`,
  );
  console.log(
    `four_windows_load: closing w${target.no}: Chromium connections to the daemon before ${beforeConns}, after ${conns} (${waited} ms after the close; the other windows' unfinished requests: ${accountable()}); its editor session's watch stream: opened ${watchBefore.opened} closed ${watchBefore.closed} before, opened ${watchAfter.opened} closed ${watchAfter.closed} after`,
  );
  if (!settled)
    throw new Error(
      `${conns} Chromium connections to the daemon ${CLOSE_BOUND} ms after w${target.no} closed; the other windows account for at most ${accountable()}`,
    );
}

// ── the run
// ───────────────────────────────────────────────────────────────────────────────────────

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  let api: Session | null = null;
  for (let no = 1; no <= WINDOWS; no++) {
    const host = await bootNew(app, launch, shots, no);
    if (no === 1) {
      if (!host.booted) throw new Error("window 1 did not boot; nothing can be measured");
      api = daemonAt(origin);
    }
    if (!host.booted || !host.page) {
      console.log(
        `four_windows_load: w${no} did not boot in time; it takes no panes, and the windows after it open under the same streams`,
      );
      continue;
    }
    const drawn = await ready(app, host, shots);
    await createSessions(api as Session, drawn);
    await startStreams(drawn.page, api as Session, steps, drawn.sessions, `w${drawn.no} `, TURNS);
    console.log(
      `four_windows_load: w${no} holds ${drawn.sessions.length} streaming panes; ${report.streamLine()} (peak ${net.peakTotal}); turn POSTs held ${net.heldTurns().length}; Chromium connections to the daemon ${chromiumConnections(port)}`,
    );
  }
  const up = wins.filter(isDrawn);
  console.log(
    `four_windows_load: ${up.length} of ${WINDOWS} window(s) booted within ${BOOT_BOUND} ms; ${PANES} session panes each; ${report.streamLine()} (peak ${net.peakTotal}); turn POSTs held ${net.heldTurns().length}; Chromium connections to the daemon ${chromiumConnections(port)}`,
  );
  await Promise.all(
    up.map((host) => host.page.screenshot({ path: join(shots, `window-${host.no}-panes.png`) })),
  );

  const spaces = await Promise.all(up.map((host) => workspaceOf(host).catch(() => "")));
  await Promise.all(
    up.map((host, index) =>
      exercise(host.ctx, {
        root: spaces[index],
        session: host.sessions[0],
        pane: 1,
        label: `w${host.no}`,
      }),
    ),
  );
  console.log(
    `four_windows_load: after the editors ${report.streamLine()} (peak ${net.peakTotal}); Chromium connections to the daemon ${chromiumConnections(port)}`,
  );

  const last = up[up.length - 1];
  await extraSession(last.page, steps, last.extra as string, PANES + 1, `w${last.no} `);
  await Promise.all(
    up.map((host) => host.page.screenshot({ path: join(shots, `window-${host.no}-end.png`) })),
  );

  // The last window of the run, which the other windows' streams and held turns surround.
  await reload(app, launch, wins[wins.length - 1], shots);

  const closing = up.find((host) => host.no >= 2);
  if (closing)
    await steps.step(`close w${closing.no} releases its streams`, CLOSE_BOUND, () =>
      closeOne(launch, closing),
    );
  else console.log("four_windows_load: no second window came up: the close step is skipped");

  const pending = report.pendingNames();
  const held = net.heldTurns();
  const endStreams = report.streamLine();
  const peaks = wins.map((host) => `w${host.no} ${net.peakByWindow.get(host.no) ?? 0}`).join(", ");
  console.log(
    `four_windows_load: at the end ${endStreams}; peak streams open: ${peaks}; total ${net.peakTotal}; turn POSTs held ${held.length} (answered when the turn parks)`,
  );
  for (const entry of net.streamsOpen()) {
    console.log(`  stream open: ${report.whose(entry)} ${entry.path}`);
  }
  report.printQueueTimes();
  // Before the quit, while the requests can still answer (sprint 707); the pending list above is
  // the gate's own, read before the reload and the close.
  await reportTracker(
    "four_windows_load",
    net,
    steps,
    wins.filter((host) => host.page !== null).map((host) => host.no),
    plant,
  );
  await quit(app, launch, steps, QUIT_BOUND, "four_windows_load");
  report.printTrace(launch, verdicts);
  report.printVerdicts(verdicts);
  return report.verdict(verdicts, pending, endStreams);
}

async function main(): Promise<void> {
  if (!Number.isInteger(WINDOWS) || WINDOWS < 1)
    throw new Error(`WINDOWS=${String(process.env.WINDOWS)}: one window at least`);
  if (TURNS !== "node" && TURNS !== "window")
    throw new Error(`WINDOW_TURNS=${String(process.env.WINDOW_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1)
    throw new Error(`PANES=${String(process.env.PANES)}: one session pane at least, the editor's`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(
    __dirname,
    "..",
    "..",
    "runs",
    "packaged",
    `sprint-664-${stamp}-${WINDOWS}x${PANES}`,
  );
  mkdirSync(shots, { recursive: true });
  const launch = launchArgs();
  plant = watchDaemon(launch);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`four_windows_load: FAIL (no verdict) — ${(err as Error).message}`);
    report.printVerdicts(verdicts);
  } finally {
    await app.close().catch(() => undefined);
    plant?.stop();
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
