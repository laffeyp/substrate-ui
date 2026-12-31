// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The preload script: what the sandboxed page may reach of the app, as `window.native`. It hands on
// the menu's keys and commands, the deep links and the ports main posts, and sends the page's
// records, menu state and asks to main.
//
// Under `sandbox: true` it can require only `electron` and Electron's small allowlist, no Node
// built-in module and no module of the project. `contextBridge.exposeInMainWorld` is the only way
// to reach the page.

import { contextBridge, ipcRenderer } from "electron";

const menuKeyListeners = new Set<(accelerator: string) => void>();
const menuCommandListeners = new Set<(id: string) => void>();
const deepLinkListeners = new Set<(url: string) => void>();

ipcRenderer.on("menu:key", (_e, accelerator: string) =>
  dispatchMenu(menuKeyListeners, accelerator),
);
ipcRenderer.on("menu:command", (_e, id: string) => dispatchMenu(menuCommandListeners, id));
ipcRenderer.on("deep-link", (_e, url: string) => dispatchDeepLink(url));

function dispatchMenu(listeners: Set<(word: string) => void>, word: string) {
  for (const cb of listeners) {
    try {
      cb(word);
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
  onMenuKey: (cb: (accelerator: string) => void) => {
    menuKeyListeners.add(cb);
    return () => menuKeyListeners.delete(cb);
  },
  onMenuCommand: (cb: (id: string) => void) => {
    menuCommandListeners.add(cb);
    return () => menuCommandListeners.delete(cb);
  },
  onDeepLink: (cb: (url: string) => void) => {
    deepLinkListeners.add(cb);
    return () => deepLinkListeners.delete(cb);
  },
  closeWindow: () => ipcRenderer.send("native:close-window"),
  menuState: (state: unknown) => ipcRenderer.send("native:menu-state", state),
  runMenuItem: (id: string) => ipcRenderer.send("native:menu-item", id),
  pickFolder: () => ipcRenderer.invoke("native:pick-folder"),
  openRecordDialog: () => ipcRenderer.invoke("native:open-record"),
  signal: (record: unknown) => ipcRenderer.send("native:signal", record),
  signalBatch: (records: unknown[]) => ipcRenderer.send("native:signals", records),
  paneLink: (paneId: number, op: "open" | "close") =>
    ipcRenderer.send("native:pane-link", paneId, op),
});
