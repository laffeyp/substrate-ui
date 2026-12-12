// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/main.ts
// Sprint 678 (connection refactor, stage 3): the service host's entry.
//
// A utility process, one for the app. electron/main.ts forks it once when the app is ready, before
// the first window, and ends it at quit after the window hosts (design paper r5, "Two kinds of host
// process"). It will hold what windows share: the file service and the watch, CLI sign-in ptys,
// model discovery, the daemon's liveness and the trace. Nothing is in it yet: it keeps a table of
// window links and answers a ping on each with a pong. The first consumers arrive in later cards
// (stage 5 onward).
//
// Sprint 712: the file service (files.ts) lives here. Each window's window host has a link of its
// own to this host: main posts `{ type: "host_link", window }` with one end of a
// MessageChannelMain, and the file service answers that window host's requests on it (the watch
// first). Its trace tags go to main, which writes them: `{ type: "trace", window, name, payload }`
// on process.parentPort.
//
// How a window link arrives: main posts `{ type: "window", window }` on process.parentPort with one
// end of a MessageChannelMain in `ports` (WORKING_AGREEMENT.md, "Electron 44.9.1: utility processes
// and ports"). The measured shape is
// process/planning/2026-12-04-connection-architecture-refactor/prototype/service_host.cjs.

// The import makes this file a module, so its `parentPort` does not collide with the window host's:
// both entries are scripts without one, and tsc puts a script's top-level names in one global
// scope.
import { FileService } from "./files";

const parentPort = process.parentPort;

const files = new FileService({
  report: (message) => parentPort.postMessage({ type: "trace", ...message }),
});

/** The window links this host holds, by window id: the end of each window's channel that main
 * posted here. */
const windowLinks = new Map<number, Electron.MessagePortMain>();

function attachWindow(window: number, port: Electron.MessagePortMain) {
  // A window that is linked again replaces its old link.
  const old = windowLinks.get(window);
  if (old && old !== port) {
    try {
      old.close();
    } catch {
      /* already closed */
    }
  }
  windowLinks.set(window, port);
  port.on("message", (ev) => {
    const m = ev.data as { op?: string; id?: number; t?: number } | null;
    if (m && m.op === "ping") port.postMessage({ ev: "pong", id: m.id, t: m.t, pid: process.pid });
  });
  // The port's `close` event is the host's only signal that the window's side is gone (prototype
  // section 3).
  port.on("close", () => {
    if (windowLinks.get(window) === port) windowLinks.delete(window);
  });
  port.start();
}

parentPort.on("message", (ev) => {
  const m = ev.data as { type?: string; window?: number } | null;
  if (m && m.type === "window" && typeof m.window === "number" && ev.ports.length > 0)
    attachWindow(m.window, ev.ports[0]);
  else if (m && m.type === "host_link" && typeof m.window === "number" && ev.ports.length > 0)
    files.attachHostLink(m.window, ev.ports[0]);
});
parentPort.postMessage({ type: "ready", pid: process.pid });
