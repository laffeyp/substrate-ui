// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { shell, type BrowserWindow } from "electron";
import { NavigationBlockedTargetKind, Signal } from "../../signals.gen";
import { isOutsideApp } from "../daemon_process";
import { traceEmit } from "../trace/trace";

export function watchNavigation(win: BrowserWindow) {
  const windowId = win.id;
  // Sprint 085b follow-up: route external links to the OS default browser
  // instead of spawning a new Electron window. The AuthPromptCard renders
  // OAuth URLs (codex device page, cursor login page, opencode provider
  // pages) as <a target="_blank">; users already have their vendor logins
  // in Safari/Chrome/Firefox. Anything not on the app's own origin gets
  // shell.openExternal + deny.
  // Every refusal is NAVIGATION_BLOCKED with the target's kind, never its address (E1).
  const targetKind = (url: string) =>
    isOutsideApp(url)
      ? NavigationBlockedTargetKind.EXTERNAL
      : /^file:/i.test(url)
        ? NavigationBlockedTargetKind.FILE
        : NavigationBlockedTargetKind.UNKNOWN;
  win.webContents.setWindowOpenHandler(({ url }) => {
    traceEmit(Signal.NAVIGATION_BLOCKED, { target_kind: targetKind(url) }, windowId);
    if (isOutsideApp(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (isOutsideApp(url)) {
      traceEmit(
        Signal.NAVIGATION_BLOCKED,
        { target_kind: NavigationBlockedTargetKind.EXTERNAL },
        windowId,
      );
      event.preventDefault();
      void shell.openExternal(url);
    }
  });
}
