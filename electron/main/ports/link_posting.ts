// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { MessageChannelMain, type BrowserWindow } from "electron";
import { Signal, PortClosedReason, PortOpenedHost, PortOpenedReason } from "../../signals.gen";
import { isAppUrl } from "../daemon_process";
import { currentServiceHost } from "../hosts/service_host";
import { windowHostOf } from "../hosts/window_hosts";
import { log } from "../log_file";
import { traceEmit } from "../trace/trace";
import {
  closeHostLink,
  closeServiceLink,
  closeWindowLevelLink,
  linksOf,
  MAX_PANE_LINKS_PER_WINDOW,
  type HostLink,
  type PaneLink,
  type ServiceLink,
  type WindowLevelLink,
} from "./link_table";

// Sprint 679 (stage 3): a port per link. A pane's page talks to its window's host over one
// MessagePort, and each window to the service host over another. Main makes the channel, posts one
// end to the host with `postMessage(msg, [port])` and the other to the window with
// `webContents.postMessage`, then relays nothing: the ports carry the traffic (design paper r5,
// "Ports"). The preload hands the window's end to the page. The shape is the prototype's
// (process/planning/2026-12-04-connection-architecture-refactor/prototype/main.cjs, `linkPane` and
// `linkService`, measured in RESULTS.md section 6).
//
// Which windows get a port. Electron's checklist item 17 asks that an IPC message's sender be
// checked (REVIEW-2026-12-04-electron-security-checklist.md, item 17). A port goes only to a window
// main created: the message that asks for it must come from a `webContents` in `windows`, the table
// createWindow fills, and from that window's main frame, at the app's own origin (`senderWindow`).
// A page that main did not create, or a frame inside one, is given nothing.
//
// How main learns of a pane (card 685). The page's pane registry asks for it:
// `native.paneLink(paneId, op)`, sent on its own channel, `native:pane-link`, where it opens or
// closes a pane (`web/controller/binding/pane_registry.ts`). Card 679 read PANE_OPENED and
// PANE_CLOSED off the window's trace instead, which made observation records a control channel: a
// change to how a pane's signals are written, batched or sampled would have broken its port. A
// signal reports what happened and does not cause it (sdd-kit-3 foundations/02, "Signal Is Not
// Log"), so the trace records are written as before and nothing acts on them.
//
// Ends. The host's end closes when the page's end does: the host's `close` event is its signal
// (prototype section 3), and a page that is gone closes its ends. Main cannot close an end it has
// posted, so PORT_CLOSED records that main's table dropped the link, for the reason named; the page
// closes its end when its pane or page goes.
const HOST_PORT_CHANNEL = "host-port";

/** True when the window's main frame is showing the app's own page. A port goes only to such a
 * page, the origin test
 *  `senderWindow` applies to a message a page sends. */
function showsAppPage(win: BrowserWindow): boolean {
  return isAppUrl(win.webContents.mainFrame.url);
}

/** Runs `post` when the host has spawned: at once if it has, else on its `spawn`. A host that exits
 * first drops it. */
function whenSpawned(host: { pid: number | null; onSpawn: Array<() => void> }, post: () => void) {
  if (host.pid !== null) post();
  else host.onSpawn.push(post);
}

/** A pane's link to its window's host, made once per pane per page: a second `open` for a linked
 * pane is ignored. */
export function openPaneLink(
  win: BrowserWindow,
  pane: number,
  reason: PortOpenedReason = PortOpenedReason.PANE_BOUND,
) {
  const windowId = win.id;
  const host = windowHostOf(windowId);
  if (!host || host.stopReason !== null) return;
  const links = linksOf(windowId);
  if (links.panes.has(pane)) return;
  if (links.panes.size >= MAX_PANE_LINKS_PER_WINDOW) {
    log(
      "window " +
        windowId +
        " holds " +
        links.panes.size +
        " pane links; pane " +
        pane +
        " gets none",
    );
    return;
  }
  const link: PaneLink = { host, posted: false };
  links.panes.set(pane, link);
  whenSpawned(host, () => {
    if (links.panes.get(pane) !== link || win.isDestroyed()) return;
    const channel = new MessageChannelMain();
    try {
      host.proc.postMessage({ type: "pane", pane }, [channel.port1]);
      win.webContents.postMessage(HOST_PORT_CHANNEL, { link: "pane", window: windowId, pane }, [
        channel.port2,
      ]);
    } catch (err) {
      links.panes.delete(pane);
      log("pane link " + windowId + "/" + pane + " not posted: " + (err as Error).message);
      return;
    }
    link.posted = true;
    traceEmit(
      Signal.PORT_OPENED,
      { host: PortOpenedHost.WINDOW_HOST, reason, pane_id: pane },
      windowId,
    );
  });
}

/** A window's link to the service host, made once per page load, when the page has loaded. */
export function openServiceLink(
  win: BrowserWindow,
  reason: PortOpenedReason = PortOpenedReason.WINDOW_CREATED,
) {
  const windowId = win.id;
  const host = currentServiceHost();
  if (!host || host.stopReason !== null) return;
  const links = linksOf(windowId);
  if (links.service) closeServiceLink(windowId, PortClosedReason.WINDOW_CLOSED);
  const link: ServiceLink = { host, posted: false };
  links.service = link;
  whenSpawned(host, () => {
    if (links.service !== link || win.isDestroyed()) return;
    const channel = new MessageChannelMain();
    try {
      host.proc.postMessage({ type: "window", window: windowId }, [channel.port1]);
      win.webContents.postMessage(HOST_PORT_CHANNEL, { link: "service", window: windowId }, [
        channel.port2,
      ]);
    } catch (err) {
      links.service = null;
      log("service link " + windowId + " not posted: " + (err as Error).message);
      return;
    }
    link.posted = true;
    traceEmit(
      Signal.PORT_OPENED,
      { host: PortOpenedHost.SERVICE_HOST, reason, window_id: windowId },
      windowId,
    );
  });
}

/** Sprint 689: a window's own link to its window host, made once per page load, when the page has
 *  loaded (as the service link is), and again for a new host when main restarts it. The host serves
 *  it with the handler a pane's link has; the page tells it from a pane's port by its meta, `link:
 *  "window"`. It goes only to a window main created, showing the app's page. */
export function openWindowLink(
  win: BrowserWindow,
  createdByMain: boolean,
  reason: PortOpenedReason = PortOpenedReason.WINDOW_CREATED,
) {
  const windowId = win.id;
  if (!createdByMain || win.isDestroyed() || !showsAppPage(win)) return;
  const host = windowHostOf(windowId);
  if (!host || host.stopReason !== null) return;
  const links = linksOf(windowId);
  if (links.window) closeWindowLevelLink(windowId, PortClosedReason.WINDOW_CLOSED);
  const link: WindowLevelLink = { host, posted: false };
  links.window = link;
  whenSpawned(host, () => {
    if (links.window !== link || win.isDestroyed()) return;
    const channel = new MessageChannelMain();
    try {
      host.proc.postMessage({ type: "window", window: windowId }, [channel.port1]);
      win.webContents.postMessage(HOST_PORT_CHANNEL, { link: "window", window: windowId }, [
        channel.port2,
      ]);
    } catch (err) {
      links.window = null;
      log("window link " + windowId + " not posted: " + (err as Error).message);
      return;
    }
    link.posted = true;
    traceEmit(
      Signal.PORT_OPENED,
      { host: PortOpenedHost.WINDOW_HOST, reason, window_id: windowId },
      windowId,
    );
  });
}

/** Sprint 712: a window's link between its window host and the service host, made when both hosts
 *  have spawned, and again when either is replaced. One end goes to each host as `{ type:
 *  "service_link" }` (the window host) and `{ type: "host_link", window }` (the service host); no
 *  page holds an end, so it is independent of the page's navigations. */
export function openHostLink(windowId: number, reason: PortOpenedReason) {
  const windowHost = windowHostOf(windowId);
  const service = currentServiceHost();
  if (!windowHost || !service || windowHost.stopReason !== null || service.stopReason !== null)
    return;
  const links = linksOf(windowId);
  if (links.host) closeHostLink(windowId, PortClosedReason.HOST_RESTARTED);
  const link: HostLink = { windowHost, serviceHost: service, posted: false };
  links.host = link;
  whenSpawned(windowHost, () =>
    whenSpawned(service, () => {
      if (links.host !== link) return;
      const channel = new MessageChannelMain();
      try {
        windowHost.proc.postMessage({ type: "service_link", window: windowId }, [channel.port1]);
        service.proc.postMessage({ type: "host_link", window: windowId }, [channel.port2]);
      } catch (err) {
        links.host = null;
        log("host link " + windowId + " not posted: " + (err as Error).message);
        return;
      }
      link.posted = true;
      traceEmit(
        Signal.PORT_OPENED,
        { host: PortOpenedHost.HOST_LINK, reason, window_id: windowId },
        windowId,
      );
    }),
  );
}
