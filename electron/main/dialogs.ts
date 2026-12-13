// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { dialog, type BrowserWindow } from "electron";
import { NativeDialogClosedDialog, NativeDialogClosedOutcome, Signal } from "../signals.gen";
import { traceEmit } from "./trace/trace";

/** Asks for a folder over `win`: the chosen path, or null on cancel. */
export async function pickFolder(
  win: BrowserWindow,
  purpose: NativeDialogClosedDialog,
  title: string,
  buttonLabel: string,
): Promise<string | null> {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title,
    properties: ["openDirectory"],
    buttonLabel,
  });
  const picked = canceled ? null : (filePaths[0] ?? null);
  const outcome = picked ? NativeDialogClosedOutcome.PICKED : NativeDialogClosedOutcome.CANCELLED;
  traceEmit(Signal.NATIVE_DIALOG_CLOSED, { dialog: purpose, outcome }, win.id);
  return picked;
}

export async function askBackendStopped(how: string, logPath: string | null): Promise<number> {
  const where = logPath
    ? "\n\nLog: " + logPath
    : "\n\nSee the terminal output for the server's error.";
  const { response } = await dialog.showMessageBox({
    type: "error",
    title: "Substrate's backend stopped",
    message: "Substrate's backend stopped",
    detail:
      "The backend server " +
      how +
      ". Sessions and records are on disk; relaunching reopens them." +
      where,
    buttons: ["Relaunch", "Quit"],
    defaultId: 0,
    cancelId: 1,
  });
  return response;
}

export function showStartupFailed(failure: Error, logPath: string | null): void {
  // F7. On a packaged Finder-launched app, a silent quit leaves the
  // user with nothing. Show a dialog naming the failure + the log
  // path. Source-mode / terminal launches also get the dialog but
  // still see the traceback in the terminal.
  // Name the log only when one was opened (packaged mode). Source mode logs to the terminal;
  // naming ~/Library/Logs/... there pointed at a file that was never written (UI sprint 097).
  const logHint = logPath
    ? "\n\nLog: " + logPath
    : "\n\nSee the terminal output for the server's error.";
  dialog.showErrorBox(
    "Substrate could not start",
    "The backend server did not come up.\n\n" + failure.message + logHint,
  );
}
