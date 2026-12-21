// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow } from "electron";
import { installMenu } from "./menu";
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
import { keepStateUnderHome, nameInstall } from "./install_identity";
import { log, setupLogFile } from "./log_file";
import { forkServiceHost } from "./hosts/service_host";
import { noteServiceReport } from "./hosts/service_reports";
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
  ServiceHostStartedReason,
  WindowOpenedCause,
} from "../shared/signals.gen";
let STORE_ENV: Record<string, string> = {};

let shellPathProbe: ShellPathProbe;

const openWindow = (cause: WindowOpenedCause) => createWindow(cause, hostSurroundings());

const hostSurroundings = (): HostSurroundings => ({
  storeEnvironment: STORE_ENV,
  windowOf,
  quitting: quitNoted,
  onServiceReport: noteServiceReport,
});

export function startApplication() {
  if (GATE_ISOLATED) configureTestDialogs();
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
    spawnDaemon(STORE_ENV, waitingForDaemonExit, (code, signal) => {
      void onBackendDied(code, signal, logPath);
    });
    try {
      const port = await waitForPortReadback(daemonPort, daemonPortDeadline);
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
