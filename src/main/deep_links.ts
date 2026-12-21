// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, type BrowserWindow } from "electron";
import { DeepLinkReceivedLinkKind, Signal } from "../shared/signals.gen";
import { log } from "./log_file";
import { traceEmit } from "./trace/trace";
import { currentWindow, hasLoaded } from "./windows/window_table";

const pendingDeepLinks: string[] = [];

export function flushPendingDeepLinks(win: BrowserWindow) {
  if (pendingDeepLinks.length > 0) {
    log("flushing " + pendingDeepLinks.length + " buffered deep-link(s)");
    for (const url of pendingDeepLinks) win.webContents.send("deep-link", url);
    pendingDeepLinks.length = 0;
  }
}

function forwardDeepLink(raw: string, scheme: string) {
  const url = String(raw).replace(new RegExp("^" + scheme + "://", "i"), "substrate://");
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
  app.setAsDefaultProtocolClient(scheme);
  app.on("open-url", (event, url) => {
    event.preventDefault();
    forwardDeepLink(url, scheme);
  });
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
