// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { BrowserWindow } from "electron";
import {
  PortClosedReason,
  PortOpenedReason,
  ServiceHostStartedReason,
  ServiceHostStoppedReason,
  WindowHostStartedReason,
  WindowHostStoppedReason,
} from "../../shared/signals.gen";
import { openHostLink, openPaneLink, openServiceLink, openWindowLink } from "../ports/link_posting";
import { closeHostLinks, windowLinksOf, windowsLinkedToService } from "../ports/link_table";
import { mayRestartHost } from "./restart_budget";
import {
  forkServiceHost,
  serviceHostGone,
  stopServiceHost,
  type ServiceHost,
  type ServiceHostWiring,
} from "./service_host";
import {
  forkWindowHost,
  stopWindowHost,
  windowHostIds,
  windowHostsGone,
  WINDOW_HOST_EXIT_WAIT_MS,
  type WindowHost,
  type WindowHostWiring,
} from "./window_hosts";

export type HostSurroundings = {
  storeEnvironment: Record<string, string>;
  windowOf: (windowId: number) => BrowserWindow | undefined;
  quitting: () => boolean;
  onServiceReport: (message: unknown) => void;
};

export const windowHostWiring = (around: HostSurroundings): WindowHostWiring => ({
  storeEnvironment: around.storeEnvironment,
  onEnded: (windowId, host) => windowHostEnded(windowId, host, around),
  windowOpen: (windowId) => around.windowOf(windowId) !== undefined,
});

export const serviceHostWiring = (around: HostSurroundings): ServiceHostWiring => ({
  storeEnvironment: around.storeEnvironment,
  onEnded: (host) => serviceHostEnded(host, around),
  onReport: around.onServiceReport,
});

function windowHostEnded(windowId: number, host: WindowHost, around: HostSurroundings) {
  const win = around.windowOf(windowId);
  const restart =
    host.stopReason === null &&
    !around.quitting() &&
    !!win &&
    !win.isDestroyed() &&
    mayRestartHost("window " + windowId);
  const { panes, hadWindowLink } = restart
    ? linksOnHost(windowId, host)
    : { panes: [], hadWindowLink: false };
  closeHostLinks(host, restart ? PortClosedReason.HOST_RESTARTED : PortClosedReason.HOST_STOPPED);
  if (restart && win) restartWindowHost(win, panes, hadWindowLink, around);
}

function linksOnHost(windowId: number, host: WindowHost) {
  const links = windowLinksOf(windowId);
  const panes = [...(links?.panes ?? [])]
    .filter(([, link]) => link.host === host)
    .map(([pane]) => pane);
  return { panes, hadWindowLink: links?.window?.host === host };
}

function serviceHostEnded(host: ServiceHost, around: HostSurroundings) {
  const restart = host.stopReason === null && !around.quitting() && mayRestartHost("service");
  const linked = restart ? windowsLinkedToService(host) : { service: [], host: [] };
  closeHostLinks(host, restart ? PortClosedReason.HOST_RESTARTED : PortClosedReason.HOST_STOPPED);
  if (restart) restartServiceHost(linked.service, linked.host, around);
}

function restartWindowHost(
  win: BrowserWindow,
  panes: number[],
  hadWindowLink: boolean,
  around: HostSurroundings,
) {
  forkWindowHost(win.id, WindowHostStartedReason.RESTARTED, windowHostWiring(around));
  openHostLink(win.id, PortOpenedReason.HOST_RESTARTED);
  if (hadWindowLink)
    openWindowLink(win, around.windowOf(win.id) === win, PortOpenedReason.HOST_RESTARTED);
  for (const pane of panes) openPaneLink(win, pane, PortOpenedReason.HOST_RESTARTED);
}

function restartServiceHost(windowIds: number[], hostLinkIds: number[], around: HostSurroundings) {
  forkServiceHost(ServiceHostStartedReason.RESTARTED, serviceHostWiring(around));
  for (const windowId of hostLinkIds) openHostLink(windowId, PortOpenedReason.HOST_RESTARTED);
  for (const windowId of windowIds) {
    const win = around.windowOf(windowId);
    if (win && !win.isDestroyed()) openServiceLink(win, PortOpenedReason.HOST_RESTARTED);
  }
}

export async function stopAllHosts() {
  for (const windowId of windowHostIds())
    stopWindowHost(windowId, WindowHostStoppedReason.APP_QUIT);
  await stopHostsAfterWindows();
}

export async function stopHostsAfterWindows() {
  await windowHostsGone(WINDOW_HOST_EXIT_WAIT_MS);
  stopServiceHost(ServiceHostStoppedReason.APP_QUIT);
  await serviceHostGone(WINDOW_HOST_EXIT_WAIT_MS);
}
