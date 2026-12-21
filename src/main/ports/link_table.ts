// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { Signal, PortClosedHost, PortClosedReason } from "../../shared/signals.gen";
import type { ServiceHost } from "../hosts/service_host";
import type { WindowHost } from "../hosts/window_hosts";
import { traceEmit } from "../trace/trace";

export const MAX_PANE_LINKS_PER_WINDOW = 64;
export type PaneLink = { host: WindowHost; posted: boolean };
export type ServiceLink = { host: ServiceHost; posted: boolean };
export type WindowLevelLink = { host: WindowHost; posted: boolean };
export type HostLink = { windowHost: WindowHost; serviceHost: ServiceHost; posted: boolean };
export type WindowLinks = {
  panes: Map<number, PaneLink>;
  service: ServiceLink | null;
  window: WindowLevelLink | null;
  host: HostLink | null;
};
const windowLinks = new Map<number, WindowLinks>();

export function linksOf(windowId: number): WindowLinks {
  let links = windowLinks.get(windowId);
  if (!links) {
    links = { panes: new Map(), service: null, window: null, host: null };
    windowLinks.set(windowId, links);
  }
  return links;
}

export const windowLinksOf = (windowId: number): WindowLinks | undefined =>
  windowLinks.get(windowId);

export function dropWindowLinks(windowId: number): void {
  windowLinks.delete(windowId);
}

export function windowsLinkedToService(host: ServiceHost): { service: number[]; host: number[] } {
  const all = [...windowLinks];
  return {
    service: all.filter(([, links]) => links.service?.host === host).map(([windowId]) => windowId),
    host: all.filter(([, links]) => links.host?.serviceHost === host).map(([windowId]) => windowId),
  };
}

export function closeWindowLevelLink(windowId: number, reason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  const link = links?.window;
  if (!links || !link) return;
  links.window = null;
  if (link.posted)
    traceEmit(
      Signal.PORT_CLOSED,
      { host: PortClosedHost.WINDOW_HOST, reason, window_id: windowId },
      windowId,
    );
}

export function closePaneLink(windowId: number, pane: number, reason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  const link = links?.panes.get(pane);
  if (!links || !link) return;
  links.panes.delete(pane);
  if (link.posted)
    traceEmit(
      Signal.PORT_CLOSED,
      { host: PortClosedHost.WINDOW_HOST, reason, pane_id: pane },
      windowId,
    );
}

export function closeServiceLink(windowId: number, reason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  const link = links?.service;
  if (!links || !link) return;
  links.service = null;
  if (link.posted)
    traceEmit(
      Signal.PORT_CLOSED,
      { host: PortClosedHost.SERVICE_HOST, reason, window_id: windowId },
      windowId,
    );
}

export function closeHostLink(windowId: number, reason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  const link = links?.host;
  if (!links || !link) return;
  links.host = null;
  if (link.posted)
    traceEmit(
      Signal.PORT_CLOSED,
      { host: PortClosedHost.HOST_LINK, reason, window_id: windowId },
      windowId,
    );
}

export function closeWindowLinks(
  windowId: number,
  paneReason: PortClosedReason,
  serviceReason: PortClosedReason,
) {
  const links = windowLinks.get(windowId);
  if (!links) return;
  for (const pane of [...links.panes.keys()]) closePaneLink(windowId, pane, paneReason);
  closeServiceLink(windowId, serviceReason);
  closeWindowLevelLink(windowId, serviceReason);
}

export function closeHostLinks(host: WindowHost | ServiceHost, reason: PortClosedReason) {
  for (const [windowId, links] of [...windowLinks]) {
    for (const [pane, link] of [...links.panes])
      if (link.host === host) closePaneLink(windowId, pane, reason);
    if (links.service && links.service.host === host) closeServiceLink(windowId, reason);
    if (links.window && links.window.host === host) closeWindowLevelLink(windowId, reason);
    if (links.host && hostLinkUses(links.host, host)) closeHostLink(windowId, reason);
  }
}

const hostLinkUses = (link: HostLink, host: WindowHost | ServiceHost): boolean =>
  link.windowHost === host || link.serviceHost === host;
