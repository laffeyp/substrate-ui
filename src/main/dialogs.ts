// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { dialog, type BrowserWindow } from "electron";
import { NativeDialogClosedDialog, NativeDialogClosedOutcome, Signal } from "../shared/signals.gen";
import { traceEmit } from "./trace/trace";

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
  const logHint = logPath
    ? "\n\nLog: " + logPath
    : "\n\nSee the terminal output for the server's error.";
  dialog.showErrorBox(
    "Substrate could not start",
    "The backend server did not come up.\n\n" + failure.message + logHint,
  );
}

export function configureTestDialogs(): void {
  dialog.showErrorBox = (title, content) => {
    console.error(`[test dialog] ${title}: ${content}`);
  };
  dialog.showMessageBox = async (
    ...args: [Electron.MessageBoxOptions] | [Electron.BaseWindow, Electron.MessageBoxOptions]
  ) => {
    const options = args[args.length - 1] as Electron.MessageBoxOptions;
    console.error(
      `[test dialog] ${options.title ?? ""}: ${options.message}\n${options.detail ?? ""}`,
    );
    return Promise.resolve({ response: options.cancelId ?? 0, checkboxChecked: false });
  };
  dialog.showOpenDialog = () => Promise.resolve({ canceled: true, filePaths: [] });
}
