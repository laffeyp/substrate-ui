// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow, shell, ipcMain, dialog, screen } from "electron";
import * as path from "node:path";
import { installMenu } from "../menu";
import {
  appPageUrl,
  appPageUrlWithoutRestore,
  daemonPort,
  daemonRunning,
  daemonUp,
  isOutsideApp,
  markDaemonUp,
  spawnDaemon,
  stopDaemonGroup,
  whenDaemonExits,
} from "./daemon_process";
import {
  HEALTH_TIMEOUT_MS,
  pollHealth,
  READBACK_TIMEOUT_MS,
  waitForPortReadback,
} from "./daemon_readiness";
import { distMain, keepStateUnderHome, nameInstall, type Identity } from "./install_identity";
import { log, setupLogFile } from "./log_file";
import {
  currentServiceHost,
  forkServiceHost,
  serviceHostGone,
  stopServiceHost,
  type ServiceHost,
  type ServiceHostWiring,
} from "./hosts/service_host";
import { dropHeldRequests, flushHeldRequests } from "./hosts/held_requests";
import { mayRestartHost } from "./hosts/restart_budget";
import {
  forkWindowHost,
  liveWindowHostCount,
  stopWindowHost,
  windowHostIds,
  windowHostsGone,
  WINDOW_HOST_EXIT_WAIT_MS,
  type WindowHost,
  type WindowHostWiring,
} from "./hosts/window_hosts";
import { trustedSender } from "./sender_check";
import {
  closeHostLink,
  closeHostLinks,
  closePaneLink,
  closeWindowLinks,
  dropWindowLinks,
  windowLinksOf,
  windowsLinkedToService,
} from "./ports/link_table";
import { openHostLink, openPaneLink, openServiceLink, openWindowLink } from "./ports/link_posting";
import { probeShellPath, restoreShellPath, type ShellPathProbe } from "./login_path";
import {
  closeTrace,
  noteWindowOpened,
  openTrace,
  startTrace,
  traceEmit,
  writeWindowRecord,
} from "./trace/trace";
import { watchFaults } from "./trace/faults";
import { asEnum, errorClass } from "./trace/vocabulary_spellings";
import {
  Signal,
  AppQuitRequestedCause,
  DeepLinkReceivedLinkKind,
  DiffReadBase,
  FileReadEncoding,
  FileWrittenEncoding,
  FileWrittenWritten,
  FilesReplacePreparedScope,
  NativeDialogClosedDialog,
  NativeDialogClosedOutcome,
  NavigationBlockedTargetKind,
  PortClosedReason,
  PortOpenedReason,
  RendererGoneReason,
  RendererRecoveryChosenAction,
  RendererRecoveryOfferedReason,
  ServiceHostStartedReason,
  ServiceHostStoppedReason,
  WindowFaultedSource,
  WindowHostStartedReason,
  WindowHostStoppedReason,
  WindowOpenedCause,
} from "../signals.gen";
/** Sprint 449: a gate's launch (harness/library/launch.ts `launchArgs` sets
 *  SUBSTRATE_GATE_ISOLATE=1). The gates run while a person works on the same machine, and their
 *  windows open on the screen in use: each window takes no focus, so the person's keys stay in
 *  their own app, and lets the OS's mouse through, since a buttonless move ends a drag's pointer
 *  capture (BLACKBOARD 2026-11-10). Playwright's input is injected into the page and still arrives.
 */
const GATE_ISOLATED = process.env.SUBSTRATE_GATE_ISOLATE === "1";
const RAPID_CRASH_GUARD_MS = 60_000;
const lastReopenAt = new Map<number, number>();
const unresponsiveDialogShown = new Set<number>();
// Sprint 489: which install this is. electron/identity.json holds one record per install (sprint
// 488); the build writes the record's name into the packaged package.json as `productName`, and
// Electron's first app.getName() returns it. In source mode package.json has no `productName`
// (its `name` is `substrate-ui-e2e`), and the record is the working install's.
let IDENTITY: Identity;

/** The store this install's server uses: the record's, unless SUBSTRATE_HOME names one. The
 * working install's record is the kernel's default `~/.substrate`, so its server is started as
 * before. */
let STORE_ENV: Record<string, string> = {};

let shellPathProbe: ShellPathProbe;

// UI sprint 147: any number of windows share the one backend. Commands act on the focused window,
// or the most recently focused one when none is (a menu click with every window minimised).
let lastFocused: BrowserWindow | null = null;
function currentWindow() {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused) return focused;
  if (lastFocused && !lastFocused.isDestroyed()) return lastFocused;
  return BrowserWindow.getAllWindows()[0] || null;
}
// Sprint 081 — buffered-pending dispatch for deep-links that fire
// before the renderer is ready. Reuses the pattern of the 2026-09-12 bridge
// (_deprecated/electron-bridge-2026-09-12/main.js). A window joins readyWindows on did-finish-load;
// pending deep-links flush in order to the first window that loads.
let readyWindows: WeakSet<WeakKey>;
const pendingDeepLinks: string[] = [];

function forwardDeepLink(raw: string) {
  // The window resolves `substrate://` links; an install with its own scheme passes them on in that
  // form.
  const url = String(raw).replace(new RegExp("^" + IDENTITY.scheme + "://", "i"), "substrate://");
  // The kind only: a link's path names a record or session, which the window resolves (E1).
  const kind = /^substrate:\/\/record\//i.test(url)
    ? DeepLinkReceivedLinkKind.RECORD
    : /^substrate:\/\/session\//i.test(url)
      ? DeepLinkReceivedLinkKind.SESSION
      : DeepLinkReceivedLinkKind.UNKNOWN;
  traceEmit(Signal.DEEP_LINK_RECEIVED, { link_kind: kind });
  const win = currentWindow();
  if (win && readyWindows.has(win)) {
    win.webContents.send("deep-link", url);
  } else {
    pendingDeepLinks.push(url);
  }
}

/** Sprint 682: a host that ends on its own while its window lives is replaced, for that window
 *  only. */
function windowHostEnded(windowId: number, host: WindowHost) {
  const win = windows.get(windowId);
  const restart =
    host.stopReason === null &&
    !quitNoted &&
    !!win &&
    !win.isDestroyed() &&
    mayRestartHost("window " + windowId);
  const panes = restart
    ? [...(windowLinksOf(windowId)?.panes ?? [])]
        .filter(([, link]) => link.host === host)
        .map(([pane]) => pane)
    : [];
  const hadWindowLink = restart && windowLinksOf(windowId)?.window?.host === host;
  closeHostLinks(host, restart ? PortClosedReason.HOST_RESTARTED : PortClosedReason.HOST_STOPPED);
  if (restart && win) restartWindowHost(win, panes, hadWindowLink);
}

/** Sprint 682: a service host that ends on its own is replaced, and every window that had a
 *  service port gets a new one. */
function serviceHostEnded(host: ServiceHost) {
  const restart = host.stopReason === null && !quitNoted && mayRestartHost("service");
  const linked = restart ? windowsLinkedToService(host) : { service: [], host: [] };
  closeHostLinks(host, restart ? PortClosedReason.HOST_RESTARTED : PortClosedReason.HOST_STOPPED);
  if (restart) restartServiceHost(linked.service, linked.host);
}

const windowHostWiring = (): WindowHostWiring => ({
  storeEnvironment: STORE_ENV,
  onEnded: windowHostEnded,
  windowOpen: (windowId) => windows.has(windowId),
});

const serviceHostWiring = (): ServiceHostWiring => ({
  storeEnvironment: STORE_ENV,
  onEnded: serviceHostEnded,
  onReport: noteServiceReport,
});

/** Sprint 682: a window's host ended on its own. Main forks a new one for that window only and
 *  posts a new port to each pane that had one (the pane registry asked once; `windowLinks` holds
 *  which panes are linked). The page's end of each old port closed with the host, and its client
 *  takes the new one (`web/transport/pane_port_client.ts`). */
function restartWindowHost(win: BrowserWindow, panes: number[], hadWindowLink: boolean) {
  forkWindowHost(win.id, WindowHostStartedReason.RESTARTED, windowHostWiring());
  openHostLink(win.id, PortOpenedReason.HOST_RESTARTED);
  // Sprint 689: the window's own link is re-posted too, if it had one. A window whose page has not
  // loaded yet gets its link at `did-finish-load`, from the new host.
  if (hadWindowLink)
    openWindowLink(win, windows.get(win.id) === win, PortOpenedReason.HOST_RESTARTED);
  for (const pane of panes) openPaneLink(win, pane, PortOpenedReason.HOST_RESTARTED);
}

/** Sprint 682: the service host ended on its own. Main forks a new one and posts a new service port
 *  to each window that had one. A window whose page has not loaded yet gets its port at
 *  `did-finish-load`, from the new host. */
function restartServiceHost(windowIds: number[], hostLinkIds: number[]) {
  forkServiceHost(ServiceHostStartedReason.RESTARTED, serviceHostWiring());
  // Sprint 712: each window's window host gets a new link to the new service host.
  for (const windowId of hostLinkIds) openHostLink(windowId, PortOpenedReason.HOST_RESTARTED);
  for (const windowId of windowIds) {
    const win = windows.get(windowId);
    if (win && !win.isDestroyed()) openServiceLink(win, PortOpenedReason.HOST_RESTARTED);
  }
}

/** A message from the service host (sprints 712 to 717): `{ type: "trace", window, name, payload
 *  }`, a tag the file service reports for main to write until the trace moves to the service host
 *  (stage 8). Only the tags of the watch, of the read group, of the listing group, of the diff
 *  group, of the search group and of the write group are written, each from a payload checked field
 *  by field, for a window main created; anything else is dropped. */
function noteServiceReport(message: unknown) {
  const m = message as {
    type?: unknown;
    window?: unknown;
    name?: unknown;
    payload?: unknown;
  } | null;
  if (!m || m.type !== "trace" || typeof m.window !== "number") return;
  const p = (m.payload ?? {}) as Record<string, unknown>;
  if (typeof p.session_id !== "string") return;
  if (m.name === Signal.FILES_WATCH_OPENED)
    writeWatchOpened(m.window, p.session_id, p.files, p.truncated);
  else if (m.name === Signal.FILES_WATCH_CLOSED && typeof p.change_events === "number") {
    traceEmit(
      Signal.FILES_WATCH_CLOSED,
      { session_id: p.session_id, change_events: p.change_events },
      m.window,
    );
  } else {
    writeFileRead(m.name, m.window, p.session_id, p);
    writeFileListing(m.name, m.window, p.session_id, p);
    writeDiffRead(m.name, m.window, p.session_id, p);
    writeFileSearch(m.name, m.window, p.session_id, p);
    writeFileWritten(m.name, m.window, p.session_id, p);
  }
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isFileReadEncoding = (value: unknown): value is FileReadEncoding =>
  Object.values<unknown>(FileReadEncoding).includes(value);

/** The tags of the read group (sprint 713), as the daemon wrote them: FILE_READ (bytes, encoding),
 *  FILE_LINES_READ (from, count) and FILE_BYTES_READ (offset, length); a payload that is not
 *  exactly that is dropped. */
function writeFileRead(
  name: unknown,
  windowId: number,
  sessionId: string,
  p: Record<string, unknown>,
) {
  if (name === Signal.FILE_READ && isCount(p.bytes) && isFileReadEncoding(p.encoding))
    traceEmit(
      Signal.FILE_READ,
      { session_id: sessionId, bytes: p.bytes, encoding: p.encoding },
      windowId,
    );
  else if (name === Signal.FILE_LINES_READ && isCount(p.from) && isCount(p.count))
    traceEmit(
      Signal.FILE_LINES_READ,
      { session_id: sessionId, from: p.from, count: p.count },
      windowId,
    );
  else if (name === Signal.FILE_BYTES_READ && isCount(p.offset) && isCount(p.length))
    traceEmit(
      Signal.FILE_BYTES_READ,
      { session_id: sessionId, offset: p.offset, length: p.length },
      windowId,
    );
}

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";

/** The tags of the listing group (sprint 714), as the daemon wrote them: FILES_LISTED (entries),
 *  FILES_LISTED_ALL (files, truncated, unreadable) and FILES_FOUND (fuzzy, name_length, files,
 *  folders, truncated, unreadable); a payload that is not exactly that is dropped. */
function writeFileListing(
  name: unknown,
  windowId: number,
  sessionId: string,
  p: Record<string, unknown>,
) {
  switch (name) {
    case Signal.FILES_LISTED:
      writeFilesListed(windowId, sessionId, p);
      break;
    case Signal.FILES_LISTED_ALL:
      writeFilesListedAll(windowId, sessionId, p);
      break;
    case Signal.FILES_FOUND:
      writeFilesFound(windowId, sessionId, p);
      break;
  }
}

function writeFilesListed(windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (isCount(p.entries))
    traceEmit(Signal.FILES_LISTED, { session_id: sessionId, entries: p.entries }, windowId);
}

function writeFilesListedAll(windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (isCount(p.files) && isFlag(p.truncated) && isCount(p.unreadable))
    traceEmit(
      Signal.FILES_LISTED_ALL,
      { session_id: sessionId, files: p.files, truncated: p.truncated, unreadable: p.unreadable },
      windowId,
    );
}

function writeFilesFound(windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (
    !isFlag(p.fuzzy) ||
    !isFlag(p.truncated) ||
    !isCount(p.name_length) ||
    !isCount(p.files) ||
    !isCount(p.folders) ||
    !isCount(p.unreadable)
  )
    return;
  traceEmit(
    Signal.FILES_FOUND,
    {
      session_id: sessionId,
      fuzzy: p.fuzzy,
      name_length: p.name_length,
      files: p.files,
      folders: p.folders,
      truncated: p.truncated,
      unreadable: p.unreadable,
    },
    windowId,
  );
}

const isDiffReadBase = (value: unknown): value is DiffReadBase =>
  Object.values<unknown>(DiffReadBase).includes(value);

/** The one optional count a DIFF_READ carries: `hunks` for one file's read, `repositories` for a
 *  plain workspace's whole read, neither for any other whole read. Null for a payload that carries
 *  both, or a count that is not a count. */
function diffReadExtra(
  p: Record<string, unknown>,
): { hunks?: number; repositories?: number } | null {
  const { hunks, repositories } = p;
  if (hunks !== undefined && repositories !== undefined) return null;
  if (hunks !== undefined) return isCount(hunks) ? { hunks } : null;
  if (repositories !== undefined) return isCount(repositories) ? { repositories } : null;
  return {};
}

/** The tag of the diff group (sprint 715), as the daemon wrote it: DIFF_READ (base, files, and the
 * one optional count above); any other payload is dropped. */
function writeDiffRead(
  name: unknown,
  windowId: number,
  sessionId: string,
  p: Record<string, unknown>,
) {
  if (name !== Signal.DIFF_READ || !isDiffReadBase(p.base) || !isCount(p.files)) return;
  const extra = diffReadExtra(p);
  if (extra !== null)
    traceEmit(
      Signal.DIFF_READ,
      { session_id: sessionId, base: p.base, files: p.files, ...extra },
      windowId,
    );
}

const isSearchFlags = (
  p: Record<string, unknown>,
): p is Record<"regex" | "word" | "truncated", boolean> =>
  isFlag(p.regex) && isFlag(p.word) && isFlag(p.truncated);
const isSearchCounts = (
  p: Record<string, unknown>,
): p is Record<"files" | "lines" | "matches" | "buffers" | "unreadable" | "names", number> =>
  isCount(p.files) &&
  isCount(p.lines) &&
  isCount(p.matches) &&
  isCount(p.buffers) &&
  isCount(p.unreadable) &&
  isCount(p.names);
const isReplaceScope = (value: unknown): value is FilesReplacePreparedScope =>
  Object.values<unknown>(FilesReplacePreparedScope).includes(value);

/** The tags of the search group (sprint 716), as the daemon wrote them: FILES_SEARCHED (regex,
 *  word, truncated and the counts files, lines, matches, buffers, unreadable, names) and
 *  FILES_REPLACE_PREPARED (scope, files, replaced); a payload that is not exactly that is dropped.
 */
function writeFileSearch(
  name: unknown,
  windowId: number,
  sessionId: string,
  p: Record<string, unknown>,
) {
  if (name === Signal.FILES_SEARCHED && isSearchFlags(p) && isSearchCounts(p)) {
    traceEmit(
      Signal.FILES_SEARCHED,
      {
        session_id: sessionId,
        regex: p.regex,
        word: p.word,
        files: p.files,
        lines: p.lines,
        matches: p.matches,
        truncated: p.truncated,
        buffers: p.buffers,
        unreadable: p.unreadable,
        names: p.names,
      },
      windowId,
    );
  } else if (
    name === Signal.FILES_REPLACE_PREPARED &&
    isReplaceScope(p.scope) &&
    isCount(p.files) &&
    isCount(p.replaced)
  ) {
    traceEmit(
      Signal.FILES_REPLACE_PREPARED,
      { session_id: sessionId, scope: p.scope, files: p.files, replaced: p.replaced },
      windowId,
    );
  }
}

const isFileWrittenWritten = (value: unknown): value is FileWrittenWritten =>
  Object.values<unknown>(FileWrittenWritten).includes(value);
const isFileWrittenEncoding = (value: unknown): value is FileWrittenEncoding =>
  Object.values<unknown>(FileWrittenEncoding).includes(value);

/** The tag of the write group (sprint 717), as the daemon wrote it: FILE_WRITTEN (bytes, created,
 *  written, seq, encoding); a payload that is not exactly that is dropped. `seq` is a whole number
 *  or null (null for an edit the record did not take, or one a running turn took). */
function writeFileWritten(
  name: unknown,
  windowId: number,
  sessionId: string,
  p: Record<string, unknown>,
) {
  if (
    name !== Signal.FILE_WRITTEN ||
    !isCount(p.bytes) ||
    !isFlag(p.created) ||
    !isFileWrittenWritten(p.written) ||
    !isFileWrittenEncoding(p.encoding)
  )
    return;
  if (p.seq !== null && !isCount(p.seq)) return;
  traceEmit(
    Signal.FILE_WRITTEN,
    {
      session_id: sessionId,
      bytes: p.bytes,
      created: p.created,
      written: p.written,
      seq: p.seq,
      encoding: p.encoding,
    },
    windowId,
  );
}

function writeWatchOpened(windowId: number, sessionId: string, files: unknown, truncated: unknown) {
  if (typeof files === "number" && typeof truncated === "boolean")
    traceEmit(Signal.FILES_WATCH_OPENED, { session_id: sessionId, files, truncated }, windowId);
}

/** Ends every host, the service host after the window hosts, and waits for each exit within its own
 * bound. */
async function stopAllHosts() {
  for (const windowId of windowHostIds())
    stopWindowHost(windowId, WindowHostStoppedReason.APP_QUIT);
  await windowHostsGone(WINDOW_HOST_EXIT_WAIT_MS);
  stopServiceHost(ServiceHostStoppedReason.APP_QUIT);
  await serviceHostGone(WINDOW_HOST_EXIT_WAIT_MS);
}

/** Windows main created, by BrowserWindow id: createWindow adds each, and its `closed` removes it.
 */
const windows = new Map<number, BrowserWindow>();
/** The window whose page sent this IPC message, or null when it is not one to act for
 * (`trustedSender`). Every channel
 *  asks this before it does anything. */
function senderWindow(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
): BrowserWindow | null {
  return trustedSender(event, BrowserWindow.fromWebContents(event.sender), windows, daemonPort());
}

// cause: boot, menu (File ▸ New Window) or activate (the Dock with no window open); v0.10.
/** Opens a window on the app's page. Opens none while the backend is down (its exit dialog leaves
 * the menu and the Dock
 *  live): the window would load a port nothing answers. */
function createWindow(cause: WindowOpenedCause) {
  if (!daemonUp()) {
    log("window not opened: the backend is not running");
    return;
  }
  noteWindowOpened();
  // Sprint 088 — the reveal shell breaks below a certain floor. Lock
  // the MINIMUM to a third of the primary display's work area; the
  // user can grow the window from there, never shrink past it. Work
  // area excludes menu bar + dock. Called at window-create time so a
  // fresh monitor arrangement takes effect on next launch.
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const minW = Math.floor(workArea.width / 3);
  const minH = Math.floor(workArea.height / 3);
  // A new window cascades from the focused one, as macOS document windows do.
  const from = currentWindow();
  const at = from ? (([x, y]) => ({ x: x + 22, y: y + 22 }))(from.getPosition()) : {};
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    ...at,
    minWidth: minW,
    minHeight: minH,
    title: "substrate",
    // Sprint 464: a gate's window is made unfocusable and hidden, then shown without the focus.
    // setFocusable(false) after the fact leaves a focused window focused on macOS (Electron: "it
    // does not remove the focus from the window"), and the Architect's dictation reached a gate's
    // code that way.
    ...(GATE_ISOLATED ? { focusable: false, show: false } : {}),
    backgroundColor: "#212327",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 12, y: 13 },
    webPreferences: {
      preload: path.join(distMain(), "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  if (GATE_ISOLATED) {
    win.setIgnoreMouseEvents(true);
    win.showInactive();
  }
  const windowId = win.id;
  windows.set(windowId, win);
  traceEmit(Signal.WINDOW_OPENED, { cause }, windowId);
  forkWindowHost(windowId, WindowHostStartedReason.CREATED, windowHostWiring());
  openHostLink(windowId, PortOpenedReason.WINDOW_CREATED);
  win.on("closed", () => {
    traceEmit(Signal.WINDOW_CLOSED, {}, windowId);
    windows.delete(windowId);
    closeWindowLinks(windowId, PortClosedReason.WINDOW_CLOSED, PortClosedReason.WINDOW_CLOSED);
    closeHostLink(windowId, PortClosedReason.WINDOW_CLOSED);
    dropWindowLinks(windowId);
    flushHeldRequests(windowId);
    stopWindowHost(windowId, WindowHostStoppedReason.WINDOW_CLOSED);
  });
  // A page that loads, or reloads, has new ports: the old page's links end when its navigation
  // starts, so the new page's `paneLink` calls link its panes afresh, and its service link is made
  // when it has loaded.
  win.webContents.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument)
      closeWindowLinks(windowId, PortClosedReason.PANE_CLOSED, PortClosedReason.WINDOW_CLOSED);
  });
  // A window's renderer that dies or hangs, and a preload that throws (v0.24, P-0.24-FAULTS): the
  // window cannot write these itself. Listening changes nothing; Electron does what it did before.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises -- Electron ignores a listener's return value, so the dialog flow runs as it always has; a rejection stays unhandled, as before
  win.webContents.on("render-process-gone", async (_e, details) => {
    const reason = asEnum(RendererGoneReason, details.reason, RendererGoneReason.ABNORMAL_EXIT);
    traceEmit(Signal.RENDERER_GONE, { reason, exit_code: details.exitCode }, windowId);
    const lastReopen = lastReopenAt.get(windowId);
    const rapid = lastReopen != null && Date.now() - lastReopen < RAPID_CRASH_GUARD_MS;
    traceEmit(
      Signal.RENDERER_RECOVERY_OFFERED,
      {
        reason: asEnum(
          RendererRecoveryOfferedReason,
          details.reason,
          RendererRecoveryOfferedReason.ABNORMAL_EXIT,
        ),
        exit_code: details.exitCode,
        rapid,
      },
      windowId,
    );
    const { response } = rapid
      ? await dialog.showMessageBox({
          type: "error",
          title: "This window crashed again",
          message: "This window crashed again",
          detail:
            "The window terminated unexpectedly (reason: '" +
            reason +
            "', code: '" +
            details.exitCode +
            "') within " +
            Math.round(RAPID_CRASH_GUARD_MS / 1000) +
            " seconds of the last reopen.\n\nReopen without loading the previous sessions?",
          buttons: ["Reopen Empty", "Close"],
          defaultId: 0,
          cancelId: 1,
        })
      : await dialog.showMessageBox({
          type: "error",
          title: "This window terminated unexpectedly",
          message: "This window terminated unexpectedly",
          detail:
            "The window terminated unexpectedly (reason: '" +
            reason +
            "', code: '" +
            details.exitCode +
            "').",
          buttons: ["Reopen", "Close"],
          defaultId: 0,
          cancelId: 1,
        });
    if (response === 0) {
      const action = rapid
        ? RendererRecoveryChosenAction.REOPEN_EMPTY
        : RendererRecoveryChosenAction.REOPEN;
      traceEmit(Signal.RENDERER_RECOVERY_CHOSEN, { action }, windowId);
      lastReopenAt.set(windowId, Date.now());
      if (rapid) {
        const url = appPageUrlWithoutRestore();
        setTimeout(() => {
          if (!win.isDestroyed()) void win.loadURL(url);
        }, 0);
      } else {
        setTimeout(() => {
          if (!win.isDestroyed()) win.webContents.reload();
        }, 0);
      }
      win.webContents.once("did-finish-load", () => {
        traceEmit(Signal.WINDOW_REOPENED, {}, windowId);
      });
    } else {
      traceEmit(
        Signal.RENDERER_RECOVERY_CHOSEN,
        { action: RendererRecoveryChosenAction.CLOSE },
        windowId,
      );
      if (!win.isDestroyed()) win.close();
    }
  });
  let unresponsiveAt: number | null = null;
  // Electron repeats unresponsive about every 16 s while a renderer stays hung (measured on
  // Electron 44, 2026-11-08): one record per hang, timed from its first report.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises -- Electron ignores a listener's return value, so the dialog flow runs as it always has; a rejection stays unhandled, as before
  win.on("unresponsive", async () => {
    if (unresponsiveAt !== null) return;
    unresponsiveAt = performance.now();
    traceEmit(Signal.WINDOW_UNRESPONSIVE, {}, windowId);
    if (unresponsiveDialogShown.has(windowId)) return;
    unresponsiveDialogShown.add(windowId);
    const { response } = await dialog.showMessageBox({
      type: "warning",
      title: "This window is not responding",
      message: "This window is not responding",
      detail: "The window stopped responding. It may recover on its own, or it can be reloaded.",
      buttons: ["Reopen", "Keep Waiting", "Close"],
      defaultId: 1,
      cancelId: 1,
    });
    unresponsiveDialogShown.delete(windowId);
    if (response === 0) {
      traceEmit(
        Signal.RENDERER_RECOVERY_OFFERED,
        {
          reason: RendererRecoveryOfferedReason.ABNORMAL_EXIT,
          exit_code: 0,
          rapid: false,
        },
        windowId,
      );
      traceEmit(
        Signal.RENDERER_RECOVERY_CHOSEN,
        { action: RendererRecoveryChosenAction.REOPEN },
        windowId,
      );
      lastReopenAt.set(windowId, Date.now());
      setTimeout(() => {
        if (!win.isDestroyed()) win.webContents.reload();
      }, 0);
      win.webContents.once("did-finish-load", () => {
        traceEmit(Signal.WINDOW_REOPENED, {}, windowId);
      });
    } else if (response === 2) {
      traceEmit(
        Signal.RENDERER_RECOVERY_OFFERED,
        {
          reason: RendererRecoveryOfferedReason.ABNORMAL_EXIT,
          exit_code: 0,
          rapid: false,
        },
        windowId,
      );
      traceEmit(
        Signal.RENDERER_RECOVERY_CHOSEN,
        { action: RendererRecoveryChosenAction.CLOSE },
        windowId,
      );
      if (!win.isDestroyed()) win.close();
    }
  });
  win.on("responsive", () => {
    if (unresponsiveAt === null) return;
    traceEmit(
      Signal.WINDOW_RESPONSIVE,
      { unresponsive_ms: Math.round(performance.now() - unresponsiveAt) },
      windowId,
    );
    unresponsiveAt = null;
  });
  win.webContents.on("preload-error", (_e, preloadPath, error) => {
    traceEmit(
      Signal.WINDOW_FAULTED,
      {
        error_type: errorClass(error),
        source: WindowFaultedSource.PRELOAD,
        where: path.basename(preloadPath),
      },
      windowId,
    );
  });
  win.on("focus", () => {
    lastFocused = win;
  });
  lastFocused = win;
  win.webContents.on("did-finish-load", () => {
    dropHeldRequests(windowId);
    openServiceLink(win);
    openWindowLink(win, windows.get(windowId) === win);
    readyWindows.add(win);
    if (pendingDeepLinks.length > 0) {
      log("flushing " + pendingDeepLinks.length + " buffered deep-link(s)");
      for (const url of pendingDeepLinks) win.webContents.send("deep-link", url);
      pendingDeepLinks.length = 0;
    }
  });
  // Sprint 085b follow-up: route external links to the OS default browser
  // instead of spawning a new Electron window. The AuthPromptCard renders
  // OAuth URLs (codex device page, cursor login page, opencode provider
  // pages) as <a target="_blank">; users already have their vendor logins
  // in Safari/Chrome/Firefox. Anything not on the app's own origin gets
  // shell.openExternal + deny.
  // Every refusal is NAVIGATION_BLOCKED with the target's kind, never its address (E1).
  const targetKind = (url: string) =>
    isOutsideApp(url)
      ? NavigationBlockedTargetKind.EXTERNAL
      : /^file:/i.test(url)
        ? NavigationBlockedTargetKind.FILE
        : NavigationBlockedTargetKind.UNKNOWN;
  win.webContents.setWindowOpenHandler(({ url }) => {
    traceEmit(Signal.NAVIGATION_BLOCKED, { target_kind: targetKind(url) }, windowId);
    if (isOutsideApp(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (isOutsideApp(url)) {
      traceEmit(
        Signal.NAVIGATION_BLOCKED,
        { target_kind: NavigationBlockedTargetKind.EXTERNAL },
        windowId,
      );
      event.preventDefault();
      void shell.openExternal(url);
    }
  });
  void win.loadURL(appPageUrl());
  if (process.env.SUBSTRATE_UI_DEBUG === "1") {
    win.webContents.openDevTools({ mode: "detach" });
  }
  return win;
}

/** Asks for a folder over the window that sent `event`: the chosen path, or null on cancel. */
async function pickFolder(
  event: Electron.IpcMainInvokeEvent,
  purpose: NativeDialogClosedDialog,
  title: string,
  buttonLabel: string,
): Promise<string | null> {
  const win = senderWindow(event);
  if (!win) return null;
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title,
    properties: ["openDirectory"],
    buttonLabel,
  });
  const picked = canceled ? null : (filePaths[0] ?? null);
  const outcome = picked ? NativeDialogClosedOutcome.PICKED : NativeDialogClosedOutcome.CANCELLED;
  traceEmit(Signal.NATIVE_DIALOG_CLOSED, { dialog: purpose, outcome }, win.id);
  return picked;
}

let appLogPath: string | null = null;
let singleInstanceLock: boolean;

async function onBackendDied(code: number | null, signal: NodeJS.Signals | null) {
  const how = signal ? "was killed (" + signal + ")" : "exited with code " + code;
  const where = appLogPath
    ? "\n\nLog: " + appLogPath
    : "\n\nSee the terminal output for the server's error.";
  const { response } = await dialog.showMessageBox({
    type: "error",
    title: "Substrate's backend stopped",
    message: "Substrate's backend stopped",
    detail:
      "The backend server " +
      how +
      ". Sessions and records are on disk; relaunching reopens them." +
      where,
    buttons: ["Relaunch", "Quit"],
    defaultId: 0,
    cancelId: 1,
  });
  noteQuit(AppQuitRequestedCause.BACKEND_DIED);
  // app.exit closes the windows without will-quit; closing them first puts each WINDOW_CLOSED
  // before the closing record (destroy guarantees "closed").
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      win.destroy();
    } catch {
      /* already gone */
    }
  }
  // Each destroyed window ended its host; their WINDOW_HOST_STOPPED records come with the exits,
  // then the service host's SERVICE_HOST_STOPPED, all before the closing record.
  await windowHostsGone(WINDOW_HOST_EXIT_WAIT_MS);
  stopServiceHost(ServiceHostStoppedReason.APP_QUIT);
  await serviceHostGone(WINDOW_HOST_EXIT_WAIT_MS);
  closeTrace();
  if (response === 0) {
    app.relaunch();
  }
  app.exit(0);
}

// Quit waits for the backend. The server's SIGTERM handler ends every
// live session (up to 10 s each) and walks the whole session catalog;
// with ~3000 sessions that outlasts an immediate Electron exit, which
// left the server finishing its shutdown unsupervised after the app
// was gone (packaged smoke, 2026-09-28). Hold the first quit, SIGTERM
// the group, and quit for real once the server exits — or once
// killServerGroup's SIGKILL fallback lands after KILL_GRACE_MS.
let quitAfterServer = false;
// APP_QUIT_REQUESTED, once per launch. Main's own quits name their cause first; any other quit
// (Cmd-Q, the Dock, logout, a test driver) reaches before-quit as "app" (v0.10).
let pendingQuitCause: AppQuitRequestedCause = AppQuitRequestedCause.APP;
let quitNoted = false;
function noteQuit(cause: AppQuitRequestedCause) {
  if (quitNoted) return;
  quitNoted = true;
  traceEmit(Signal.APP_QUIT_REQUESTED, { cause });
}
// Sprints 677 and 678: a quit that is about to proceed ends the window hosts first and waits for
// their exits, so each WINDOW_HOST_STOPPED (reason app_quit, or window_closed for a host whose
// window already closed) is written before the closing record; then it ends the service host, which
// the windows' hosts may still have been using, and waits for its exit, so SERVICE_HOST_STOPPED is
// written before the closing record too. The wait happens once; a host that outlasts its bound does
// not hold the quit.
let hostsQuitHeld = false;
function holdQuitForHosts(event: Electron.Event) {
  if (hostsQuitHeld || (liveWindowHostCount() === 0 && !currentServiceHost())) return;
  hostsQuitHeld = true;
  event.preventDefault();
  void stopAllHosts().then(() => app.quit());
}

export function startApplication() {
  startTrace();
  watchFaults();
  ipcMain.on("native:signal", (event, record) => {
    const win = senderWindow(event);
    if (win) writeWindowRecord(win.id, record);
  });
  // Sprint 532: one frame's records, written in order. The window buffers its records and sends
  // them once per animation frame (web/instrumentation/signal_emitter.ts), so the per-record IPC
  // during a streaming flood becomes one send per frame. Each record is stamped, written and
  // checked exactly as a single native:signal, in the order the array holds.
  ipcMain.on("native:signals", (event, records) => {
    const win = senderWindow(event);
    if (!win || !Array.isArray(records)) return;
    for (const record of records) writeWindowRecord(win.id, record);
  });
  const install = nameInstall();
  IDENTITY = install.identity;
  STORE_ENV = install.storeEnvironment;
  keepStateUnderHome();
  shellPathProbe = probeShellPath();
  readyWindows = new WeakSet();
  /** `native:pane-link`: the page asks main to open or close one pane's link. The sender is checked
   *  first (`senderWindow`: a window main created, its main frame, the app's origin), then both
   *  arguments: the pane id must be a non-negative safe integer and `op` one of the two words.
   *  Anything else is dropped, with no reply. */
  ipcMain.on("native:pane-link", (event, paneId: unknown, op: unknown) => {
    if (typeof paneId !== "number" || !Number.isSafeInteger(paneId) || paneId < 0) return;
    if (op !== "open" && op !== "close") return;
    const win = senderWindow(event);
    if (!win) return;
    if (op === "open") openPaneLink(win, paneId);
    else closePaneLink(win.id, paneId, PortClosedReason.PANE_CLOSED);
  });
  // Sprint 081 — deep-link protocol handler. Register substrate:// so
  // `open substrate://record/<id>` from anywhere on the system opens
  // the app (or focuses it if already running) and hands the URL to
  // the renderer. macOS delivers via app.on("open-url"); Windows and
  // Linux via app.on("second-instance") on argv. For a shipping
  // installer, an Info.plist entry via electron-forge completes the
  // system-registered handshake; dev-mode setAsDefaultProtocolClient
  // is enough for the exit test that emits open-url from main.
  app.setAsDefaultProtocolClient(IDENTITY.scheme);
  app.on("open-url", (event, url) => {
    event.preventDefault();
    forwardDeepLink(url);
  });
  // Single-instance lock so a second `open substrate://...` focuses
  // the existing window and hands off its argv-carried URL rather
  // than launching a second app.
  singleInstanceLock = app.requestSingleInstanceLock();
  if (!singleInstanceLock) {
    app.quit();
  } else {
    app.on("second-instance", (_e, argv) => {
      const win = currentWindow();
      if (win) {
        if (win.isMinimized()) win.restore();
        if (!GATE_ISOLATED) win.focus();
      }
      for (const arg of argv) {
        if (typeof arg === "string" && arg.toLowerCase().startsWith(IDENTITY.scheme + "://"))
          forwardDeepLink(arg);
      }
    });
  }
  void app.whenReady().then(async () => {
    // Sprint 094: a second instance (lock not acquired) has already called
    // app.quit(); it must not set up logging or spawn a backend on its way
    // out. Electron's requestSingleInstanceLock example registers its
    // whenReady work only in the lock-acquired branch; this guard is that.
    if (!singleInstanceLock) return;
    const logPath = setupLogFile();
    appLogPath = logPath;
    openTrace(GATE_ISOLATED);
    log(await restoreShellPath(shellPathProbe));
    // Sprint 678: the service host is forked after the login shell's PATH is restored, so it
    // inherits the PATH the daemon's child gets (the CLIs and ptys it will hold later need it), and
    // before the daemon and the first window.
    forkServiceHost(ServiceHostStartedReason.BOOT, serviceHostWiring());
    spawnDaemon(
      STORE_ENV,
      () => quitAfterServer,
      (code, signal) => void onBackendDied(code, signal),
    );
    try {
      const port = await waitForPortReadback(daemonPort, Date.now() + READBACK_TIMEOUT_MS);
      log("server bound port=" + port);
      await pollHealth(port, Date.now() + HEALTH_TIMEOUT_MS);
      log("server up on http://127.0.0.1:" + port);
      markDaemonUp();
    } catch (err) {
      log("startup failed: " + (err as Error).message);
      // F7. On a packaged Finder-launched app, a silent quit leaves the
      // user with nothing. Show a dialog naming the failure + the log
      // path. Source-mode / terminal launches also get the dialog but
      // still see the traceback in the terminal.
      // Name the log only when one was opened (packaged mode). Source mode logs to the terminal;
      // naming ~/Library/Logs/... there pointed at a file that was never written (UI sprint 097).
      const logHint = logPath
        ? "\n\nLog: " + logPath
        : "\n\nSee the terminal output for the server's error.";
      dialog.showErrorBox(
        "Substrate could not start",
        "The backend server did not come up.\n\n" + (err as Error).message + logHint,
      );
      stopDaemonGroup();
      pendingQuitCause = AppQuitRequestedCause.STARTUP_FAILED;
      app.quit();
      return;
    }
    createWindow(WindowOpenedCause.BOOT);
    // The menu reports each command it sends to a window (MENU_COMMAND_SENT).
    installMenu(
      currentWindow,
      () => createWindow(WindowOpenedCause.MENU),
      (command: string, win: BrowserWindow) =>
        traceEmit(Signal.MENU_COMMAND_SENT, { command }, win.id),
    );
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(WindowOpenedCause.ACTIVATE);
    });
  });
  // F6. macOS lifecycle: closing every window does NOT quit the app;
  // clicking the Dock icon fires `activate` and reopens a window. The
  // window's server MUST outlive the window — otherwise `activate`
  // recreates the window pointing at a dead port. Kill the server only
  // on real quit (Cmd-Q → `before-quit`) or on non-macOS platforms.
  // Review 2026-09-28 § F6.
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      pendingQuitCause = AppQuitRequestedCause.LAST_WINDOW;
      app.quit();
    }
  });
  app.on("before-quit", (event) => {
    noteQuit(pendingQuitCause);
    if (!daemonRunning()) {
      holdQuitForHosts(event);
      return;
    }
    event.preventDefault();
    if (quitAfterServer) return;
    quitAfterServer = true;
    log("quit requested; waiting for server shutdown");
    whenDaemonExits(() => app.quit());
    stopDaemonGroup();
  });
  // The launch's closing record: the server's exit and the trace's write and loss counts (S2: the
  // last line of main.jsonl). will-quit runs after before-quit has waited for the server.
  app.on("will-quit", closeTrace);
  // Sprint 085 followup — renderer asks main to close its window
  // when Cmd-W closes the last remaining pane.
  ipcMain.on("native:close-window", (event) => {
    senderWindow(event)?.close();
  });

  // F362: File ▸ Open Record… (⌘O) when the window has no pane picker showing; the window attaches
  // the picked record. Sprint 086: the Records surface's "Add workspace" picks a workspace.
  ipcMain.handle("native:open-record", (event) =>
    pickFolder(event, NativeDialogClosedDialog.OPEN_RECORD, "Open Record", "Open"),
  );
  ipcMain.handle("native:pick-folder", (event) =>
    pickFolder(event, NativeDialogClosedDialog.PICK_FOLDER, "Add workspace", "Add"),
  );
}
