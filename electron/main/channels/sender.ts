// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { BrowserWindow } from "electron";
import { daemonPort } from "../daemon_process";
import { trustedSender } from "../sender_check";
import { openWindows } from "../windows/window_table";

/** The window whose page sent this IPC message, or null when it is not one to act for
 * (`trustedSender`). Every channel
 *  asks this before it does anything. */
export function senderWindow(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
): BrowserWindow | null {
  return trustedSender(
    event,
    BrowserWindow.fromWebContents(event.sender),
    openWindows,
    daemonPort(),
  );
}
