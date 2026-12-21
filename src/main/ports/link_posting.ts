// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { MessageChannelMain, type BrowserWindow } from "electron";
import {
  Signal,
  PortClosedReason,
  PortOpenedHost,
  PortOpenedReason,
} from "../../shared/signals.gen";
import { isAppUrl } from "../backend_process";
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

const HOST_PORT_CHANNEL = "host-port";

function showsAppPage(win: BrowserWindow): boolean {
  return isAppUrl(win.webContents.mainFrame.url);
}

function whenSpawned(host: { pid: number | null; onSpawn: Array<() => void> }, post: () => void) {
  if (host.pid !== null) post();
  else host.onSpawn.push(post);
}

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
