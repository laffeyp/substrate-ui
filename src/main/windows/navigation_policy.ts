// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { shell, type BrowserWindow } from "electron";
import { NavigationBlockedTargetKind, Signal } from "../../shared/signals.gen";
import { isOutsideApp } from "../backend_process";
import { traceEmit } from "../trace/trace";

export function watchNavigation(win: BrowserWindow) {
  const windowId = win.id;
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
