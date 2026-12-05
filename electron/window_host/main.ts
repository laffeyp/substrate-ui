// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/window_host/main.ts
// Sprint 677 (connection refactor, stage 3): the window host's entry.
//
// A utility process, one per window. electron/main.ts forks it when it creates the window and kills it
// when the window closes (design paper r5, "Two kinds of host process"). This is the skeleton the later
// cards fill: it keeps a table of pane links and answers a ping on each with a pong. The window does not
// talk to its host yet; the first consumer is card 681 (a pane's record stream), and requests move in with
// card 680.
//
// How a pane link arrives: main posts `{ type: "pane", pane }` on process.parentPort with one end of a
// MessageChannelMain in `ports` (WORKING_AGREEMENT.md, "Electron 44.9.1: utility processes and ports").
// The measured shape is process/planning/2026-12-04-connection-architecture-refactor/prototype/window_host.cjs.

const parentPort = process.parentPort;

/** The pane links this host holds, by pane id: the end of each pane's channel that main posted here. */
const paneLinks = new Map<number, Electron.MessagePortMain>();

function attachPane(pane: number, port: Electron.MessagePortMain) {
  // A pane that is linked again (its window reloaded, or main restarted its link) replaces its old link.
  const old = paneLinks.get(pane);
  if (old && old !== port) { try { old.close(); } catch { /* already closed */ } }
  paneLinks.set(pane, port);
  port.on("message", (ev) => {
    const m = ev.data as { op?: string; id?: number; t?: number } | null;
    if (m && m.op === "ping") port.postMessage({ ev: "pong", id: m.id, t: m.t, pid: process.pid });
  });
  // The port's `close` event is the host's only signal that the pane's side is gone (prototype section 3).
  port.on("close", () => { if (paneLinks.get(pane) === port) paneLinks.delete(pane); });
  port.start();
}

parentPort.on("message", (ev) => {
  const m = ev.data as { type?: string; pane?: number } | null;
  if (m && m.type === "pane" && typeof m.pane === "number" && ev.ports.length > 0) attachPane(m.pane, ev.ports[0]);
});
parentPort.postMessage({ type: "ready", pid: process.pid });
