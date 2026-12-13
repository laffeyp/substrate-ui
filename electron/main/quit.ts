// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow } from "electron";
import { AppQuitRequestedCause, Signal } from "../signals.gen";
import { daemonRunning, stopDaemonGroup, whenDaemonExits } from "./daemon_process";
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
let waitingForDaemon = false;
// APP_QUIT_REQUESTED, once per launch. Main's own quits name their cause first; any other quit
// (Cmd-Q, the Dock, logout, a test driver) reaches before-quit as "app" (v0.10).
let pendingCause: AppQuitRequestedCause = AppQuitRequestedCause.APP;
let noted = false;
export const quitNoted = (): boolean => noted;
export const waitingForDaemonExit = (): boolean => waitingForDaemon;
export function noteQuit(cause: AppQuitRequestedCause) {
  if (noted) return;
  noted = true;
  traceEmit(Signal.APP_QUIT_REQUESTED, { cause });
}
// Sprints 677 and 678: a quit that is about to proceed ends the window hosts first and waits for
// their exits, so each WINDOW_HOST_STOPPED (reason app_quit, or window_closed for a host whose
// window already closed) is written before the closing record; then it ends the service host, which
// the windows' hosts may still have been using, and waits for its exit, so SERVICE_HOST_STOPPED is
// written before the closing record too. The wait happens once; a host that outlasts its bound does
// not hold the quit.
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
  // F6. macOS lifecycle: closing every window does NOT quit the app;
  // clicking the Dock icon fires `activate` and reopens a window. The
  // window's server MUST outlive the window — otherwise `activate`
  // recreates the window pointing at a dead port. Kill the server only
  // on real quit (Cmd-Q → `before-quit`) or on non-macOS platforms.
  // Review 2026-09-28 § F6.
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
  // The launch's closing record: the server's exit and the trace's write and loss counts (S2: the
  // last line of main.jsonl). will-quit runs after before-quit has waited for the server.
  app.on("will-quit", closeTrace);
}
