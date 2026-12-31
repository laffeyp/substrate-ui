// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { ipcMain } from "electron";
import { isMenuState } from "../../shared/menu_state";
import { NativeDialogClosedDialog, PortClosedReason } from "../../shared/signals.gen";
import { pickFolder } from "../dialogs";
import { noteMenuState, runMenuItem } from "../menu";
import { openPaneLink } from "../ports/link_posting";
import { closePaneLink } from "../ports/link_table";
import { writeWindowRecord } from "../trace/trace";
import { senderWindow } from "./sender";

export function registerNativeChannels() {
  ipcMain.on("native:signal", (event, record) => {
    const win = senderWindow(event);
    if (win) writeWindowRecord(win.id, record);
  });
  ipcMain.on("native:signals", (event, records) => {
    const win = senderWindow(event);
    if (!win || !Array.isArray(records)) return;
    for (const record of records) writeWindowRecord(win.id, record);
  });
  ipcMain.on("native:pane-link", (event, paneId: unknown, op: unknown) => {
    if (typeof paneId !== "number" || !Number.isSafeInteger(paneId) || paneId < 0) return;
    if (op !== "open" && op !== "close") return;
    const win = senderWindow(event);
    if (!win) return;
    if (op === "open") openPaneLink(win, paneId);
    else closePaneLink(win.id, paneId, PortClosedReason.PANE_CLOSED);
  });
  ipcMain.on("native:menu-state", (event, state: unknown) => {
    const win = senderWindow(event);
    if (win && isMenuState(state)) noteMenuState(win.id, state);
  });
  ipcMain.on("native:menu-item", (event, id: unknown) => {
    if (senderWindow(event) && typeof id === "string") runMenuItem(id);
  });
  ipcMain.on("native:close-window", (event) => {
    senderWindow(event)?.close();
  });

  ipcMain.handle("native:open-record", (event) => {
    const win = senderWindow(event);
    if (!win) return null;
    return pickFolder(win, NativeDialogClosedDialog.OPEN_RECORD, "Open Record", "Open");
  });
  ipcMain.handle("native:pick-folder", (event) => {
    const win = senderWindow(event);
    if (!win) return null;
    return pickFolder(win, NativeDialogClosedDialog.PICK_FOLDER, "Add workspace", "Add");
  });
}
