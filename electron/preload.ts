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

import { contextBridge, ipcRenderer } from "electron";

// Menu-command dispatch. Every menu item in electron/menu.ts that
// carries a click handler calls webContents.send("menu:<command>",
// payload). The renderer subscribes via window.native.onMenuCommand.
// The wrapper delivers only the parsed command + payload; the raw
// IpcRendererEvent stays inside the preload per the Electron 44
// security guide's approved contextBridge pattern.
const menuListeners = new Set<(command: string, payload: unknown) => void>();
const deepLinkListeners = new Set<(url: string) => void>();

ipcRenderer.on("menu:open-record", (_e, p) => dispatchMenu("open-record", p));
ipcRenderer.on("menu:open", (_e, p) => dispatchMenu("open", p));
ipcRenderer.on("menu:close-pane", (_e, p) => dispatchMenu("close-pane", p));
ipcRenderer.on("menu:save", (_e, p) => dispatchMenu("save", p));
ipcRenderer.on("menu:undo", (_e, p) => dispatchMenu("undo", p));
ipcRenderer.on("menu:redo", (_e, p) => dispatchMenu("redo", p));
ipcRenderer.on("menu:close-window", (_e, p) => dispatchMenu("close-window", p));
ipcRenderer.on("menu:toggle-meta", (_e, p) => dispatchMenu("toggle-meta", p));
ipcRenderer.on("menu:toggle-assays", (_e, p) => dispatchMenu("toggle-assays", p));
ipcRenderer.on("menu:toggle-editor", (_e, p) => dispatchMenu("toggle-editor", p));
ipcRenderer.on("menu:editor-dock", (_e, p) => dispatchMenu("editor-dock", p));
ipcRenderer.on("menu:quick-open", (_e, p) => dispatchMenu("quick-open", p));
ipcRenderer.on("menu:editor-swap", (_e, p) => dispatchMenu("editor-swap", p));
ipcRenderer.on("menu:editor-focus", (_e, p) => dispatchMenu("editor-focus", p));
ipcRenderer.on("menu:settings", (_e, p) => dispatchMenu("settings", p));
ipcRenderer.on("deep-link", (_e, url: string) => dispatchDeepLink(url));

function dispatchMenu(command: string, payload: unknown) {
  for (const cb of menuListeners) {
    try {
      cb(command, payload);
    } catch (err) {
      console.error("[native] menu listener threw", err);
    }
  }
}

function dispatchDeepLink(url: string) {
  for (const cb of deepLinkListeners) {
    try {
      cb(url);
    } catch (err) {
      console.error("[native] deep-link listener threw", err);
    }
  }
}

// Sprint 679 (connection refactor, stage 3): the ports main makes for this window's links. Main
// posts each with webContents.postMessage("host-port", meta, [port]) (electron/main.ts, "a port per
// link"): one per pane, to its window host, and one for the window, to the service host. A port
// cannot cross contextBridge, and the page's world is isolated, so the preload hands it over with
// window.postMessage, the route the prototype measured to work in this app's sandboxed,
// context-isolated windows (prototype/RESULTS.md section 6; Electron's message-ports tutorial,
// "Communicating directly between the main process and the main world of a context-isolated page").
// The page listens for a `message` event whose data has `hostPort` and whose `ports[0]` is the
// port. Nothing new is exposed on `window.native`. targetOrigin is "*" because the page may be an
// http or a file page (an origin of "null"); the message goes to this window only. Any script in
// the page can post the same shape to itself, so the page's listener takes a port only from an
// event whose `source` is `window`, as prototype/page.js does, and whose `hostPort` names a link it
// expects. The meta is copied field by field, so only the three fields main sends pass.
ipcRenderer.on("host-port", (event, meta) => {
  if (event.ports.length !== 1 || !meta || typeof meta !== "object") return;
  const {
    link,
    window: windowId,
    pane,
  } = meta as { link?: unknown; window?: unknown; pane?: unknown };
  // Sprint 689: "window" is the window's own link to its window host, for requests that belong to
  // no pane; the page tells it from a pane's port by this meta. It carries the window's id and no
  // pane.
  if (link !== "pane" && link !== "service" && link !== "window") return;
  window.postMessage(
    { hostPort: { link, window: windowId, ...(link === "pane" ? { pane } : {}) } },
    "*",
    [...event.ports],
  );
});

contextBridge.exposeInMainWorld("native", {
  platform: process.platform,
  isElectron: true,
  onMenuCommand: (cb: (command: string, payload: unknown) => void) => {
    menuListeners.add(cb);
    return () => menuListeners.delete(cb);
  },
  onDeepLink: (cb: (url: string) => void) => {
    deepLinkListeners.add(cb);
    return () => deepLinkListeners.delete(cb);
  },
  // Sprint 085 followup — renderer-triggered window close, used when
  // Cmd-W closes the last remaining pane and the app should exit.
  closeWindow: () => ipcRenderer.send("native:close-window"),
  // Sprint 086 — folder picker for "Add workspace" on the Records
  // surface. Returns the picked path or null on cancel.
  pickFolder: () => ipcRenderer.invoke("native:pick-folder"),
  openRecordDialog: () => ipcRenderer.invoke("native:open-record"),
  // The window's vocabulary records; main writes them to this launch's trace folder
  // (window-<id>.jsonl).
  signal: (record: unknown) => ipcRenderer.send("native:signal", record),
  // Sprint 532: one frame's records in one IPC. The window buffers records and flushes once per
  // animation frame (web/instrumentation/signal_emitter.ts), so the per-record IPC during a
  // streaming flood
  // becomes one send per frame; main writes each in order (native:signals).
  signalBatch: (records: unknown[]) => ipcRenderer.send("native:signals", records),
  // Sprint 685: the pane registry tells main where it opens or closes a pane, so main makes or ends
  // that pane's port to its window host. Its own channel, not the trace: a signal reports what
  // happened and does not cause it. Main checks the sender and both arguments (electron/main.ts,
  // `native:pane-link`); nothing comes back.
  paneLink: (paneId: number, op: "open" | "close") =>
    ipcRenderer.send("native:pane-link", paneId, op),
});
