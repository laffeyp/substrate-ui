// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow, ipcMain, dialog } from "electron";
import { installMenu } from "../menu";
import {
  daemonPort,
  daemonRunning,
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
import { keepStateUnderHome, nameInstall, type Identity } from "./install_identity";
import { log, setupLogFile } from "./log_file";
import { currentServiceHost, forkServiceHost } from "./hosts/service_host";
import {
  stopAllHosts,
  stopHostsAfterWindows,
  serviceHostWiring,
  type HostSurroundings,
} from "./hosts/host_supervisor";
import { liveWindowHostCount } from "./hosts/window_hosts";
import { pickFolder } from "./dialogs";
import { trustedSender } from "./sender_check";
import { createWindow, GATE_ISOLATED } from "./windows/create_window";
import { currentWindow, hasLoaded, openWindows, windowOf } from "./windows/window_table";
import { closePaneLink } from "./ports/link_table";
import { openPaneLink } from "./ports/link_posting";
import { probeShellPath, restoreShellPath, type ShellPathProbe } from "./login_path";
import { closeTrace, openTrace, startTrace, traceEmit, writeWindowRecord } from "./trace/trace";
import { watchFaults } from "./trace/faults";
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
  PortClosedReason,
  ServiceHostStartedReason,
  WindowOpenedCause,
} from "../signals.gen";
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

// Sprint 081 — buffered-pending dispatch for deep-links that fire
// before the renderer is ready. Reuses the pattern of the 2026-09-12 bridge
// (_deprecated/electron-bridge-2026-09-12/main.js). A window joins readyWindows on did-finish-load;
// pending deep-links flush in order to the first window that loads.
const pendingDeepLinks: string[] = [];

function flushPendingDeepLinks(win: BrowserWindow) {
  if (pendingDeepLinks.length > 0) {
    log("flushing " + pendingDeepLinks.length + " buffered deep-link(s)");
    for (const url of pendingDeepLinks) win.webContents.send("deep-link", url);
    pendingDeepLinks.length = 0;
  }
}

const openWindow = (cause: WindowOpenedCause) =>
  createWindow(cause, hostSurroundings(), flushPendingDeepLinks);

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
  if (win && hasLoaded(win)) {
    win.webContents.send("deep-link", url);
  } else {
    pendingDeepLinks.push(url);
  }
}

const hostSurroundings = (): HostSurroundings => ({
  storeEnvironment: STORE_ENV,
  windowOf,
  quitting: () => quitNoted,
  onServiceReport: noteServiceReport,
});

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

/** The window whose page sent this IPC message, or null when it is not one to act for
 * (`trustedSender`). Every channel
 *  asks this before it does anything. */
function senderWindow(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
): BrowserWindow | null {
  return trustedSender(
    event,
    BrowserWindow.fromWebContents(event.sender),
    openWindows,
    daemonPort(),
  );
}

function pickFolderOver(
  event: Electron.IpcMainInvokeEvent,
  purpose: NativeDialogClosedDialog,
  title: string,
  buttonLabel: string,
): Promise<string | null> {
  const win = senderWindow(event);
  return win ? pickFolder(win, purpose, title, buttonLabel) : Promise.resolve(null);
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
  await stopHostsAfterWindows();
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
    forkServiceHost(ServiceHostStartedReason.BOOT, serviceHostWiring(hostSurroundings()));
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
    openWindow(WindowOpenedCause.BOOT);
    // The menu reports each command it sends to a window (MENU_COMMAND_SENT).
    installMenu(
      currentWindow,
      () => openWindow(WindowOpenedCause.MENU),
      (command: string, win: BrowserWindow) =>
        traceEmit(Signal.MENU_COMMAND_SENT, { command }, win.id),
    );
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) openWindow(WindowOpenedCause.ACTIVATE);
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
    pickFolderOver(event, NativeDialogClosedDialog.OPEN_RECORD, "Open Record", "Open"),
  );
  ipcMain.handle("native:pick-folder", (event) =>
    pickFolderOver(event, NativeDialogClosedDialog.PICK_FOLDER, "Add workspace", "Add"),
  );
}
