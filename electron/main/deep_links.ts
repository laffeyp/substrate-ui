// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, type BrowserWindow } from "electron";
import { DeepLinkReceivedLinkKind, Signal } from "../signals.gen";
import { log } from "./log_file";
import { traceEmit } from "./trace/trace";
import { currentWindow, hasLoaded } from "./windows/window_table";

// Sprint 081 — buffered-pending dispatch for deep-links that fire
// before the renderer is ready. Reuses the pattern of the 2026-09-12 bridge
// (_deprecated/electron-bridge-2026-09-12/main.js). A window joins the window table's loaded set
// on did-finish-load; pending deep-links flush in order to the first window that loads.
const pendingDeepLinks: string[] = [];

export function flushPendingDeepLinks(win: BrowserWindow) {
  if (pendingDeepLinks.length > 0) {
    log("flushing " + pendingDeepLinks.length + " buffered deep-link(s)");
    for (const url of pendingDeepLinks) win.webContents.send("deep-link", url);
    pendingDeepLinks.length = 0;
  }
}

function forwardDeepLink(raw: string, scheme: string) {
  // The window resolves `substrate://` links; an install with its own scheme passes them on in that
  // form.
  const url = String(raw).replace(new RegExp("^" + scheme + "://", "i"), "substrate://");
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

export function registerDeepLinks(scheme: string, gateIsolated: boolean): boolean {
  // Sprint 081 — deep-link protocol handler. Register substrate:// so
  // `open substrate://record/<id>` from anywhere on the system opens
  // the app (or focuses it if already running) and hands the URL to
  // the renderer. macOS delivers via app.on("open-url"); Windows and
  // Linux via app.on("second-instance") on argv. For a shipping
  // installer, an Info.plist entry via electron-forge completes the
  // system-registered handshake; dev-mode setAsDefaultProtocolClient
  // is enough for the exit test that emits open-url from main.
  app.setAsDefaultProtocolClient(scheme);
  app.on("open-url", (event, url) => {
    event.preventDefault();
    forwardDeepLink(url, scheme);
  });
  // Single-instance lock so a second `open substrate://...` focuses
  // the existing window and hands off its argv-carried URL rather
  // than launching a second app.
  const singleInstanceLock = app.requestSingleInstanceLock();
  if (!singleInstanceLock) {
    app.quit();
  } else {
    app.on("second-instance", (_e, argv) => {
      const win = currentWindow();
      if (win) {
        if (win.isMinimized()) win.restore();
        if (!gateIsolated) win.focus();
      }
      for (const argument of argv) {
        if (typeof argument === "string" && argument.toLowerCase().startsWith(scheme + "://"))
          forwardDeepLink(argument, scheme);
      }
    });
  }
  return singleInstanceLock;
}
