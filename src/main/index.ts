// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The entry of the app's main process. It names the install, starts the trace, the service host and
// the backend, and opens the first window once the backend answers.

import { app, BrowserWindow } from "electron";
import {
  AppQuitRequestedCause,
  ServiceHostStartedReason,
  Signal,
  WindowOpenedCause,
} from "../shared/signals.gen";
import {
  daemonPort,
  daemonPortDeadline,
  markDaemonUp,
  spawnDaemon,
  stopDaemonGroup,
} from "./backend_process";
import { HEALTH_TIMEOUT_MS, pollHealth, waitForPortReadback } from "./backend_readiness";
import { registerNativeChannels } from "./channels/native_channels";
import { registerDeepLinks } from "./deep_links";
import { configureTestDialogs, showStartupFailed } from "./dialogs";
import { serviceHostWiring, type HostSurroundings } from "./hosts/host_supervisor";
import { forkServiceHost } from "./hosts/service_host";
import { noteServiceReport } from "./hosts/service_reports";
import { keepStateUnderHome, nameInstall } from "./install_identity";
import { log, setupLogFile } from "./log_file";
import { probeShellPath, restoreShellPath, type ShellPathProbe } from "./login_path";
import { installMenu } from "./menu";
import {
  onBackendDied,
  quitNoted,
  quitWithCause,
  registerQuit,
  waitingForDaemonExit,
} from "./quit";
import { watchFaults } from "./trace/faults";
import { openTrace, startTrace, traceEmit } from "./trace/trace";
import { createWindow, GATE_ISOLATED } from "./windows/create_window";
import { currentWindow, windowOf } from "./windows/window_table";

function startApplication() {
  if (GATE_ISOLATED) configureTestDialogs();
  startTrace();
  watchFaults();
  registerNativeChannels();
  const { identity, storeEnvironment } = nameInstall();
  keepStateUnderHome();
  const shellPathProbe = probeShellPath();
  const surroundings: HostSurroundings = {
    storeEnvironment,
    windowOf,
    quitting: quitNoted,
    onServiceReport: noteServiceReport,
  };
  const singleInstanceLock = registerDeepLinks(identity.scheme, GATE_ISOLATED);
  void app.whenReady().then(async () => {
    if (singleInstanceLock) await bringUp(surroundings, shellPathProbe);
  });
  registerQuit();
}

async function bringUp(surroundings: HostSurroundings, shellPathProbe: ShellPathProbe) {
  const logPath = setupLogFile();
  openTrace(GATE_ISOLATED);
  log(await restoreShellPath(shellPathProbe));
  forkServiceHost(ServiceHostStartedReason.BOOT, serviceHostWiring(surroundings));
  spawnDaemon(surroundings.storeEnvironment, waitingForDaemonExit, (code, signal) => {
    void onBackendDied(code, signal, logPath);
  });
  try {
    await waitForBackend();
  } catch (failure) {
    giveUpStart(failure as Error, logPath);
    return;
  }
  openFirstWindow(surroundings);
}

async function waitForBackend() {
  const port = await waitForPortReadback(daemonPort, daemonPortDeadline);
  log("server bound port=" + port);
  await pollHealth(port, Date.now() + HEALTH_TIMEOUT_MS);
  log("server up on http://127.0.0.1:" + port);
  markDaemonUp();
}

function giveUpStart(failure: Error, logPath: string | null) {
  log("startup failed: " + failure.message);
  showStartupFailed(failure, logPath);
  stopDaemonGroup();
  quitWithCause(AppQuitRequestedCause.STARTUP_FAILED);
}

function openFirstWindow(surroundings: HostSurroundings) {
  const openWindow = (cause: WindowOpenedCause) => createWindow(cause, surroundings);
  openWindow(WindowOpenedCause.BOOT);
  installMenu(
    currentWindow,
    () => openWindow(WindowOpenedCause.MENU),
    (command, win) => traceEmit(Signal.MENU_COMMAND_SENT, { command }, win.id),
  );
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) openWindow(WindowOpenedCause.ACTIVATE);
  });
}

startApplication();
