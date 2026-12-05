// Throwaway prototype (card 661). A sandboxed preload (it requires only `electron`): receives the ports main posts with
// webContents.postMessage and hands them to the context-isolated page with window.postMessage, the tutorial's
// "main world" pattern (docs/tutorial/message-ports.md). It exposes nothing else.
"use strict";

const { ipcRenderer } = require("electron");

ipcRenderer.on("host-port", (event, meta) => {
  window.postMessage({ hostPort: meta }, "*", event.ports);
});
