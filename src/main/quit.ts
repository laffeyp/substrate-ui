// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow } from "electron";
import { AppQuitRequestedCause, Signal } from "../shared/signals.gen";
import { daemonRunning, stopDaemonGroup, whenDaemonExits } from "./backend_process";
import { askBackendStopped } from "./dialogs";
import { stopAllHosts, stopHostsAfterWindows } from "./hosts/host_supervisor";
import { currentServiceHost } from "./hosts/service_host";
import { liveWindowHostCount } from "./hosts/window_hosts";
import { log } from "./log_file";
import { closeTrace, traceEmit } from "./trace/trace";

export async function onBackendDied(
  code: number | null,
  signal: NodeJS.Signals | null,
  logPath: string | null,
) {
  const how = signal ? "was killed (" + signal + ")" : "exited with code " + code;
  const response = await askBackendStopped(how, logPath);
  noteQuit(AppQuitRequestedCause.BACKEND_DIED);
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      win.destroy();
    } catch {}
  }
  await stopHostsAfterWindows();
  closeTrace();
  if (response === 0) {
    app.relaunch();
  }
  app.exit(0);
}

let waitingForDaemon = false;
let pendingCause: AppQuitRequestedCause = AppQuitRequestedCause.APP;
let noted = false;
export const quitNoted = (): boolean => noted;
export const waitingForDaemonExit = (): boolean => waitingForDaemon;
export function noteQuit(cause: AppQuitRequestedCause) {
  if (noted) return;
  noted = true;
  traceEmit(Signal.APP_QUIT_REQUESTED, { cause });
}
let hostsHeld = false;
function holdQuitForHosts(event: Electron.Event) {
  if (hostsHeld || (liveWindowHostCount() === 0 && !currentServiceHost())) return;
  hostsHeld = true;
  event.preventDefault();
  void stopAllHosts().then(() => app.quit());
}

export function quitWithCause(cause: AppQuitRequestedCause) {
  pendingCause = cause;
  app.quit();
}

export function registerQuit() {
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      quitWithCause(AppQuitRequestedCause.LAST_WINDOW);
    }
  });
  app.on("before-quit", (event) => {
    noteQuit(pendingCause);
    if (!daemonRunning()) {
      holdQuitForHosts(event);
      return;
    }
    event.preventDefault();
    if (waitingForDaemon) return;
    waitingForDaemon = true;
    log("quit requested; waiting for server shutdown");
    whenDaemonExits(() => app.quit());
    stopDaemonGroup();
  });
  app.on("will-quit", closeTrace);
}
