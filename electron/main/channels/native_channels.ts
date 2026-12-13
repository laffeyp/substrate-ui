// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { ipcMain } from "electron";
import { NativeDialogClosedDialog, PortClosedReason } from "../../signals.gen";
import { pickFolder } from "../dialogs";
import { openPaneLink } from "../ports/link_posting";
import { closePaneLink } from "../ports/link_table";
import { writeWindowRecord } from "../trace/trace";
import { senderWindow } from "./sender";

export function registerNativeChannels() {
  ipcMain.on("native:signal", (event, record) => {
    const win = senderWindow(event);
    if (win) writeWindowRecord(win.id, record);
  });
  // Sprint 532: one frame's records, written in order. The window buffers its records and sends
  // them once per animation frame (web/instrumentation/signal_emitter.ts), so the per-record IPC
  // during a streaming flood becomes one send per frame. Each record is stamped, written and
  // checked exactly as a single native:signal, in the order the array holds.
  ipcMain.on("native:signals", (event, records) => {
    const win = senderWindow(event);
    if (!win || !Array.isArray(records)) return;
    for (const record of records) writeWindowRecord(win.id, record);
  });
  /** `native:pane-link`: the page asks main to open or close one pane's link. The sender is checked
   *  first (`senderWindow`: a window main created, its main frame, the app's origin), then both
   *  arguments: the pane id must be a non-negative safe integer and `op` one of the two words.
   *  Anything else is dropped, with no reply. */
  ipcMain.on("native:pane-link", (event, paneId: unknown, op: unknown) => {
    if (typeof paneId !== "number" || !Number.isSafeInteger(paneId) || paneId < 0) return;
    if (op !== "open" && op !== "close") return;
    const win = senderWindow(event);
    if (!win) return;
    if (op === "open") openPaneLink(win, paneId);
    else closePaneLink(win.id, paneId, PortClosedReason.PANE_CLOSED);
  });
  // Sprint 085 followup — renderer asks main to close its window
  // when Cmd-W closes the last remaining pane.
  ipcMain.on("native:close-window", (event) => {
    senderWindow(event)?.close();
  });

  // F362: File ▸ Open Record… (⌘O) when the window has no pane picker showing; the window attaches
  // the picked record. Sprint 086: the Records surface's "Add workspace" picks a workspace.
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
