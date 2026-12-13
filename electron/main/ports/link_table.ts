// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { Signal, PortClosedHost, PortClosedReason } from "../../signals.gen";
import type { ServiceHost } from "../hosts/service_host";
import type { WindowHost } from "../hosts/window_hosts";
import { traceEmit } from "../trace/trace";

/** A window holds at most 8 panes (web/app/derive/panes.ts MAX_PANES). Eight times that is the most
 *  links one window's messages can make main keep, so a page that sends `open` for ids it never
 *  opens cannot grow main's table or its channels without bound. */
export const MAX_PANE_LINKS_PER_WINDOW = 64;
export type PaneLink = { host: WindowHost; posted: boolean };
export type ServiceLink = { host: ServiceHost; posted: boolean };
/** Sprint 689: the window's own link to its window host, for requests that belong to the window and
 * to no pane. */
export type WindowLevelLink = { host: WindowHost; posted: boolean };
/** Sprint 712: the link between a window's window host and the service host, which carries the
 *  window host's file requests (the watch first). It has no page end and does not end when the page
 *  navigates; it ends with either host or with the window. */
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

/** The links one window holds, or undefined for a window with none. */
export const windowLinksOf = (windowId: number): WindowLinks | undefined =>
  windowLinks.get(windowId);

/** A window closed: its row leaves the table. */
export function dropWindowLinks(windowId: number): void {
  windowLinks.delete(windowId);
}

/** The windows that hold a link to this service host: the page's service port, and (sprint 712) the
 * window host's file link. */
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

/** Every link of a window ends: its page navigated, or the window closed. */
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

/** A host ended: every link that went to it ends with it, for `reason` (host_restarted when main
 *  replaces the host and posts new ports, host_stopped when it does not). */
export function closeHostLinks(host: WindowHost | ServiceHost, reason: PortClosedReason) {
  for (const [windowId, links] of [...windowLinks]) {
    for (const [pane, link] of [...links.panes])
      if (link.host === host) closePaneLink(windowId, pane, reason);
    if (links.service && links.service.host === host) closeServiceLink(windowId, reason);
    if (links.window && links.window.host === host) closeWindowLevelLink(windowId, reason);
    if (links.host && hostLinkUses(links.host, host)) closeHostLink(windowId, reason);
  }
}

/** True when `host` is one of the two ends of the window's host link. */
const hostLinkUses = (link: HostLink, host: WindowHost | ServiceHost): boolean =>
  link.windowHost === host || link.serviceHost === host;
