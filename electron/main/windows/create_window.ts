// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { BrowserWindow, screen } from "electron";
import * as path from "node:path";
import {
  PortClosedReason,
  PortOpenedReason,
  Signal,
  WindowFaultedSource,
  WindowHostStartedReason,
  WindowHostStoppedReason,
  WindowOpenedCause,
} from "../../signals.gen";
import { appPageUrl, daemonUp } from "../daemon_process";
import { dropHeldRequests, flushHeldRequests } from "../hosts/held_requests";
import { windowHostWiring, type HostSurroundings } from "../hosts/host_supervisor";
import { forkWindowHost, stopWindowHost } from "../hosts/window_hosts";
import { flushPendingDeepLinks } from "../deep_links";
import { distMain } from "../install_identity";
import { log } from "../log_file";
import { openHostLink, openServiceLink, openWindowLink } from "../ports/link_posting";
import { closeHostLink, closeWindowLinks, dropWindowLinks } from "../ports/link_table";
import { noteWindowOpened, traceEmit } from "../trace/trace";
import { errorClass } from "../trace/vocabulary_spellings";
import { watchNavigation } from "./navigation_policy";
import { watchRendererRecovery } from "./renderer_recovery";
import {
  addWindow,
  currentWindow,
  noteFocused,
  noteLoaded,
  removeWindow,
  windowOf,
} from "./window_table";

/** Sprint 449: a gate's launch (harness/library/launch.ts `launchArgs` sets
 *  SUBSTRATE_GATE_ISOLATE=1). The gates run while a person works on the same machine, and their
 *  windows open on the screen in use: each window takes no focus, so the person's keys stay in
 *  their own app, and lets the OS's mouse through, since a buttonless move ends a drag's pointer
 *  capture (BLACKBOARD 2026-11-10). Playwright's input is injected into the page and still arrives.
 */
export const GATE_ISOLATED = process.env.SUBSTRATE_GATE_ISOLATE === "1";

// cause: boot, menu (File ▸ New Window) or activate (the Dock with no window open); v0.10.
/** Opens a window on the app's page. Opens none while the backend is down (its exit dialog leaves
 * the menu and the Dock
 *  live): the window would load a port nothing answers. */
export function createWindow(cause: WindowOpenedCause, around: HostSurroundings) {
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
  const minimumWidth = Math.floor(workArea.width / 3);
  const minimumHeight = Math.floor(workArea.height / 3);
  // A new window cascades from the focused one, as macOS document windows do.
  const from = currentWindow();
  const at = from ? (([left, top]) => ({ x: left + 22, y: top + 22 }))(from.getPosition()) : {};
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    ...at,
    minWidth: minimumWidth,
    minHeight: minimumHeight,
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
  addWindow(win);
  traceEmit(Signal.WINDOW_OPENED, { cause }, windowId);
  forkWindowHost(windowId, WindowHostStartedReason.CREATED, windowHostWiring(around));
  openHostLink(windowId, PortOpenedReason.WINDOW_CREATED);
  win.on("closed", () => {
    traceEmit(Signal.WINDOW_CLOSED, {}, windowId);
    removeWindow(windowId);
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
  watchRendererRecovery(win);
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
    noteFocused(win);
  });
  noteFocused(win);
  win.webContents.on("did-finish-load", () => {
    dropHeldRequests(windowId);
    openServiceLink(win);
    openWindowLink(win, windowOf(windowId) === win);
    noteLoaded(win);
    flushPendingDeepLinks(win);
  });
  watchNavigation(win);
  void win.loadURL(appPageUrl());
  if (process.env.SUBSTRATE_UI_DEBUG === "1") {
    win.webContents.openDevTools({ mode: "detach" });
  }
  return win;
}
