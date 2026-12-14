// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow } from "electron";
import { installMenu } from "./menu";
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
let STORE_ENV: Record<string, string> = {};

let shellPathProbe: ShellPathProbe;

const openWindow = (cause: WindowOpenedCause) => createWindow(cause, hostSurroundings());

const hostSurroundings = (): HostSurroundings => ({
  storeEnvironment: STORE_ENV,
  windowOf,
  quitting: quitNoted,
  onServiceReport: noteServiceReport,
});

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

function diffReadExtra(
  p: Record<string, unknown>,
): { hunks?: number; repositories?: number } | null {
  const { hunks, repositories } = p;
  if (hunks !== undefined && repositories !== undefined) return null;
  if (hunks !== undefined) return isCount(hunks) ? { hunks } : null;
  if (repositories !== undefined) return isCount(repositories) ? { repositories } : null;
  return {};
}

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
    if (!singleInstanceLock) return;
    const logPath = setupLogFile();
    openTrace(GATE_ISOLATED);
    log(await restoreShellPath(shellPathProbe));
    forkServiceHost(ServiceHostStartedReason.BOOT, serviceHostWiring(hostSurroundings()));
    const startupFailure = spawnDaemon(STORE_ENV, waitingForDaemonExit, (code, signal) => {
      void onBackendDied(code, signal, logPath);
    });
    try {
      const port = await waitForPortReadback(
        daemonPort,
        Date.now() + READBACK_TIMEOUT_MS,
        startupFailure,
      );
      log("server bound port=" + port);
      await pollHealth(port, Date.now() + HEALTH_TIMEOUT_MS, startupFailure);
      await markDaemonUp(startupFailure);
      log("server up on http://127.0.0.1:" + port);
    } catch (err) {
      if (waitingForDaemonExit()) return;
      log("startup failed: " + (err as Error).message);
      showStartupFailed(err as Error, logPath);
      stopDaemonGroup();
      quitWithCause(AppQuitRequestedCause.STARTUP_FAILED);
      return;
    }
    openWindow(WindowOpenedCause.BOOT);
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
