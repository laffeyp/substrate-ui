// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The preload script: what the sandboxed page may reach of the app, as `window.native`. It hands on
// the menu's commands, the deep links and the ports main posts, and sends the page's records and
// asks to main.
//
// Under `sandbox: true` it can require only `electron` and Electron's small allowlist, no Node
// built-in module and no module of the project. The menu's words are therefore imported as a type
// and spelled out here. `contextBridge.exposeInMainWorld` is the only way to reach the page.

import { contextBridge, ipcRenderer } from "electron";
import type { MenuCommand } from "../shared/menu_commands";

const menuListeners = new Set<(command: string, payload: unknown) => void>();
const deepLinkListeners = new Set<(url: string) => void>();

const menuWords: readonly MenuCommand[] = [
  "open",
  "save",
  "close-pane",
  "undo",
  "redo",
  "toggle-meta",
  "toggle-assays",
  "toggle-editor",
  "editor-dock",
  "editor-swap",
  "editor-focus",
  "quick-open",
  "settings",
];
for (const word of menuWords) ipcRenderer.on("menu:" + word, (_e, p) => dispatchMenu(word, p));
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

ipcRenderer.on("host-port", (event, meta) => {
  if (event.ports.length !== 1 || !meta || typeof meta !== "object") return;
  const {
    link,
    window: windowId,
    pane,
  } = meta as { link?: unknown; window?: unknown; pane?: unknown };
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
  closeWindow: () => ipcRenderer.send("native:close-window"),
  pickFolder: () => ipcRenderer.invoke("native:pick-folder"),
  openRecordDialog: () => ipcRenderer.invoke("native:open-record"),
  signal: (record: unknown) => ipcRenderer.send("native:signal", record),
  signalBatch: (records: unknown[]) => ipcRenderer.send("native:signals", records),
  paneLink: (paneId: number, op: "open" | "close") =>
    ipcRenderer.send("native:pane-link", paneId, op),
});
