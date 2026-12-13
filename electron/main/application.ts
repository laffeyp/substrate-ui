// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow } from "electron";
import { installMenu } from "../menu";
import { daemonPort, markDaemonUp, spawnDaemon, stopDaemonGroup } from "./daemon_process";
import {
  HEALTH_TIMEOUT_MS,
  pollHealth,
  READBACK_TIMEOUT_MS,
  waitForPortReadback,
} from "./daemon_readiness";
import { registerNativeChannels } from "./channels/native_channels";
import { registerDeepLinks } from "./deep_links";
import { showStartupFailed } from "./dialogs";
import { keepStateUnderHome, nameInstall } from "./install_identity";
import { log, setupLogFile } from "./log_file";
import { forkServiceHost } from "./hosts/service_host";
import { serviceHostWiring, type HostSurroundings } from "./hosts/host_supervisor";
import { probeShellPath, restoreShellPath, type ShellPathProbe } from "./login_path";
import {
  onBackendDied,
  quitNoted,
  quitWithCause,
  registerQuit,
  waitingForDaemonExit,
} from "./quit";
import { openTrace, startTrace, traceEmit } from "./trace/trace";
import { watchFaults } from "./trace/faults";
import { createWindow, GATE_ISOLATED } from "./windows/create_window";
import { currentWindow, windowOf } from "./windows/window_table";
import {
  Signal,
  AppQuitRequestedCause,
  DiffReadBase,
  FileReadEncoding,
  FileWrittenEncoding,
  FileWrittenWritten,
  FilesReplacePreparedScope,
  ServiceHostStartedReason,
  WindowOpenedCause,
} from "../signals.gen";
/** The store this install's server uses: the record's, unless SUBSTRATE_HOME names one. The
 * working install's record is the kernel's default `~/.substrate`, so its server is started as
 * before. */
let STORE_ENV: Record<string, string> = {};

let shellPathProbe: ShellPathProbe;

const openWindow = (cause: WindowOpenedCause) => createWindow(cause, hostSurroundings());

const hostSurroundings = (): HostSurroundings => ({
  storeEnvironment: STORE_ENV,
  windowOf,
  quitting: quitNoted,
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

export function startApplication() {
  startTrace();
  watchFaults();
  registerNativeChannels();
  const install = nameInstall();
  STORE_ENV = install.storeEnvironment;
  keepStateUnderHome();
  shellPathProbe = probeShellPath();
  const singleInstanceLock = registerDeepLinks(install.identity.scheme, GATE_ISOLATED);
  void app.whenReady().then(async () => {
    // Sprint 094: a second instance (lock not acquired) has already called
    // app.quit(); it must not set up logging or spawn a backend on its way
    // out. Electron's requestSingleInstanceLock example registers its
    // whenReady work only in the lock-acquired branch; this guard is that.
    if (!singleInstanceLock) return;
    const logPath = setupLogFile();
    openTrace(GATE_ISOLATED);
    log(await restoreShellPath(shellPathProbe));
    // Sprint 678: the service host is forked after the login shell's PATH is restored, so it
    // inherits the PATH the daemon's child gets (the CLIs and ptys it will hold later need it), and
    // before the daemon and the first window.
    forkServiceHost(ServiceHostStartedReason.BOOT, serviceHostWiring(hostSurroundings()));
    spawnDaemon(STORE_ENV, waitingForDaemonExit, (code, signal) => {
      void onBackendDied(code, signal, logPath);
    });
    try {
      const port = await waitForPortReadback(daemonPort, Date.now() + READBACK_TIMEOUT_MS);
      log("server bound port=" + port);
      await pollHealth(port, Date.now() + HEALTH_TIMEOUT_MS);
      log("server up on http://127.0.0.1:" + port);
      markDaemonUp();
    } catch (err) {
      log("startup failed: " + (err as Error).message);
      showStartupFailed(err as Error, logPath);
      stopDaemonGroup();
      quitWithCause(AppQuitRequestedCause.STARTUP_FAILED);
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
  registerQuit();
}
