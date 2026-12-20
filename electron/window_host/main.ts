// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window host's entry: a utility process, one for each window, that carries the window's
// requests and streams to the daemon and to the service host.
//
// Main forks it when it creates the window and posts it ports on `process.parentPort`: `{ type:
// "pane", pane }` with a pane's, `{ type: "window", window }` with the window's own and `{ type:
// "service_link" }` with the one to the service host. The host posts `ready` when it starts. When a
// port closes with no page left to hear what that cancelled, it posts `held_unheard`. Main posts
// `release` as it ends the host; the host cancels everything it holds and answers `held_at_stop`.

import type { HostPort } from "./host_port";
import { heldAtStop, serveLink, type HeldRequest } from "./page_link";
import { DaemonRequests, type DaemonLike } from "./requests";
import { routedDaemon } from "./routed_daemon";
import { ServiceLink } from "./service_link";

export { movedRequest } from "./moved_routes";
export { NO_DEADLINE_MS } from "./page_link";
export { ServiceLink, routedDaemon, type DaemonLike, type HostPort };

interface ParentPortLike {
  on(event: "message", listener: (ev: { data: unknown; ports: HostPort[] }) => void): unknown;
  postMessage(message: unknown): void;
}

const parentPort = (process as unknown as { parentPort?: ParentPortLike }).parentPort;

const defaultDaemon = new DaemonRequests();
export const serviceLink = new ServiceLink();
const routed: DaemonLike = routedDaemon(defaultDaemon, serviceLink);

const paneLinks = new Map<number, HostPort>();
let windowLink: HostPort | null = null;

function tellMain(message: { type: "held_unheard" | "held_at_stop"; items: HeldRequest[] }): void {
  try {
    parentPort?.postMessage(message);
  } catch {}
}

function tellUnheard(items: HeldRequest[]): void {
  if (items.length > 0) tellMain({ type: "held_unheard", items });
}

export function attachPane(pane: number, port: HostPort, daemon: DaemonLike = routed) {
  const old = paneLinks.get(pane);
  if (old && old !== port) {
    try {
      old.close();
    } catch {}
  }
  paneLinks.set(pane, port);
  serveLink(port, daemon, (unheard) => {
    if (paneLinks.get(pane) === port) paneLinks.delete(pane);
    tellUnheard(unheard);
  });
}

export function attachWindow(port: HostPort, daemon: DaemonLike = routed) {
  const old = windowLink;
  if (old && old !== port) {
    try {
      old.close();
    } catch {}
  }
  windowLink = port;
  serveLink(
    port,
    daemon,
    (unheard) => {
      if (windowLink === port) windowLink = null;
      tellUnheard(unheard);
    },
    true,
  );
}

function onParentMessage(ev: { data: unknown; ports: HostPort[] }): void {
  const m = ev.data as { type?: string; pane?: number; window?: number } | null;
  if (!m) return;
  if (m.type === "release") {
    tellMain({ type: "held_at_stop", items: heldAtStop() });
    return;
  }
  const port = ev.ports[0] as HostPort | undefined;
  if (port === undefined) return;
  if (m.type === "pane" && typeof m.pane === "number") attachPane(m.pane, port);
  else if (m.type === "window" && typeof m.window === "number") attachWindow(port);
  else if (m.type === "service_link") serviceLink.attach(port);
}

if (parentPort) {
  parentPort.on("message", onParentMessage);
  parentPort.postMessage({ type: "ready", pid: process.pid });
}
