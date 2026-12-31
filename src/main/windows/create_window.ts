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
} from "../../shared/signals.gen";
import { appPageUrl, daemonUp } from "../backend_process";
import { dropHeldRequests, flushHeldRequests } from "../hosts/held_requests";
import { windowHostWiring, type HostSurroundings } from "../hosts/host_supervisor";
import { forkWindowHost, stopWindowHost } from "../hosts/window_hosts";
import { flushPendingDeepLinks } from "../deep_links";
import { distMain } from "../install_identity";
import { log } from "../log_file";
import { forgetMenuState } from "../menu";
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

export const GATE_ISOLATED = process.env.SUBSTRATE_GATE_ISOLATE === "1";

export function createWindow(cause: WindowOpenedCause, around: HostSurroundings) {
  if (!daemonUp()) {
    log("window not opened: the backend is not running");
    return;
  }
  noteWindowOpened();
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const minimumWidth = Math.floor(workArea.width / 3);
  const minimumHeight = Math.floor(workArea.height / 3);
  const from = currentWindow();
  const at = from ? (([left, top]) => ({ x: left + 22, y: top + 22 }))(from.getPosition()) : {};
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    ...at,
    minWidth: minimumWidth,
    minHeight: minimumHeight,
    title: "substrate",
    ...(GATE_ISOLATED ? { focusable: false, show: false } : {}),
    backgroundColor: "#212327",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 12, y: 13 },
    webPreferences: {
      preload: path.join(distMain(), "preload", "index.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      ...(GATE_ISOLATED ? { backgroundThrottling: false } : {}),
    },
  });
  if (GATE_ISOLATED) {
    win.setIgnoreMouseEvents(true);
    if (process.env.SUBSTRATE_TEST_SHOW_WINDOWS === "1") win.showInactive();
  }
  const windowId = win.id;
  addWindow(win);
  traceEmit(Signal.WINDOW_OPENED, { cause }, windowId);
  forkWindowHost(windowId, WindowHostStartedReason.CREATED, windowHostWiring(around));
  openHostLink(windowId, PortOpenedReason.WINDOW_CREATED);
  win.on("closed", () => {
    traceEmit(Signal.WINDOW_CLOSED, {}, windowId);
    removeWindow(windowId);
    forgetMenuState(windowId);
    closeWindowLinks(windowId, PortClosedReason.WINDOW_CLOSED, PortClosedReason.WINDOW_CLOSED);
    closeHostLink(windowId, PortClosedReason.WINDOW_CLOSED);
    dropWindowLinks(windowId);
    flushHeldRequests(windowId);
    stopWindowHost(windowId, WindowHostStoppedReason.WINDOW_CLOSED);
  });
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
  if (
    process.env.SUBSTRATE_UI_DEBUG === "1" &&
    (!GATE_ISOLATED || process.env.SUBSTRATE_TEST_SHOW_WINDOWS === "1")
  ) {
    win.webContents.openDevTools({ mode: "detach", activate: !GATE_ISOLATED });
  }
  return win;
}
