"use strict";
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/preload.ts
// Sprint 078 — tiny placeholder for the Electron wrapping's
// preload. Exposes window.native so the renderer can detect it is
// running inside Electron. Sprint 080 grows this to carry menu-
// command events; Sprint 081 grows it to carry deep-link events.
//
// Under sandbox: true (webPreferences), this file imports only
// `electron` and Electron's small sandboxed allowlist — nothing
// under node:fs, node:child_process, or the wider Node built-in
// set. contextBridge.exposeInMainWorld is the only way to reach
// the renderer.
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
// Menu-command dispatch. Every menu item in electron/menu.ts that
// carries a click handler calls webContents.send("menu:<command>",
// payload). The renderer subscribes via window.native.onMenuCommand.
// The wrapper delivers only the parsed command + payload; the raw
// IpcRendererEvent stays inside the preload per the Electron 44
// security guide's approved contextBridge pattern.
const menuListeners = new Set();
const deepLinkListeners = new Set();
electron_1.ipcRenderer.on("menu:open-record", (_e, p) => dispatchMenu("open-record", p));
electron_1.ipcRenderer.on("menu:open", (_e, p) => dispatchMenu("open", p));
electron_1.ipcRenderer.on("menu:close-pane", (_e, p) => dispatchMenu("close-pane", p));
electron_1.ipcRenderer.on("menu:save", (_e, p) => dispatchMenu("save", p));
electron_1.ipcRenderer.on("menu:undo", (_e, p) => dispatchMenu("undo", p));
electron_1.ipcRenderer.on("menu:redo", (_e, p) => dispatchMenu("redo", p));
electron_1.ipcRenderer.on("menu:close-window", (_e, p) => dispatchMenu("close-window", p));
electron_1.ipcRenderer.on("menu:toggle-meta", (_e, p) => dispatchMenu("toggle-meta", p));
electron_1.ipcRenderer.on("menu:toggle-assays", (_e, p) => dispatchMenu("toggle-assays", p));
electron_1.ipcRenderer.on("menu:toggle-editor", (_e, p) => dispatchMenu("toggle-editor", p));
electron_1.ipcRenderer.on("menu:editor-dock", (_e, p) => dispatchMenu("editor-dock", p));
electron_1.ipcRenderer.on("menu:quick-open", (_e, p) => dispatchMenu("quick-open", p));
electron_1.ipcRenderer.on("menu:editor-swap", (_e, p) => dispatchMenu("editor-swap", p));
electron_1.ipcRenderer.on("menu:editor-focus", (_e, p) => dispatchMenu("editor-focus", p));
electron_1.ipcRenderer.on("menu:settings", (_e, p) => dispatchMenu("settings", p));
electron_1.ipcRenderer.on("deep-link", (_e, url) => dispatchDeepLink(url));
function dispatchMenu(command, payload) {
    for (const cb of menuListeners) {
        try {
            cb(command, payload);
        }
        catch (err) {
            console.error("[native] menu listener threw", err);
        }
    }
}
function dispatchDeepLink(url) {
    for (const cb of deepLinkListeners) {
        try {
            cb(url);
        }
        catch (err) {
            console.error("[native] deep-link listener threw", err);
        }
    }
}
electron_1.contextBridge.exposeInMainWorld("native", {
    platform: process.platform,
    isElectron: true,
    onMenuCommand: (cb) => {
        menuListeners.add(cb);
        return () => menuListeners.delete(cb);
    },
    onDeepLink: (cb) => {
        deepLinkListeners.add(cb);
        return () => deepLinkListeners.delete(cb);
    },
    // Sprint 085 followup — renderer-triggered window close, used when
    // Cmd-W closes the last remaining pane and the app should exit.
    closeWindow: () => electron_1.ipcRenderer.send("native:close-window"),
    // Sprint 086 — folder picker for "Add workspace" on the Records
    // surface. Returns the picked path or null on cancel.
    pickFolder: () => electron_1.ipcRenderer.invoke("native:pick-folder"),
    openRecordDialog: () => electron_1.ipcRenderer.invoke("native:open-record"),
    // The window's vocabulary records; main writes them to this launch's trace folder (window-<id>.jsonl).
    signal: (record) => electron_1.ipcRenderer.send("native:signal", record),
    // Sprint 532: one frame's records in one IPC. The window buffers records and flushes once per
    // animation frame (web/vm/instrumentation/sdd.ts), so the per-record IPC during a streaming flood
    // becomes one send per frame; main writes each in order (native:signals).
    signalBatch: (records) => electron_1.ipcRenderer.send("native:signals", records),
});
