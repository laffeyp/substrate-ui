// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { RequestCancelledReason, RequestCancelledRouteFamily, Signal } from "../../signals.gen";
import { traceEmit } from "../trace/trace";
import { asEnum } from "../trace/vocabulary_spellings";
import type { HostProcess } from "./host_process";

/** The requests a window's host cancelled that no page was left to hear, by window: held until main
 *  knows whether the window closed. A page that navigated (a reload) closes its ports as a closed
 *  window's do; its window lives, and these are dropped when the new page has loaded. A window that
 *  closes writes them (`flushHeldRequests`). */
const unheard = new Map<number, Array<{ id: string; family: string }>>();

function heldItems(message: { items?: unknown }): Array<{ id: string; family: string }> {
  if (!Array.isArray(message.items)) return [];
  const items: Array<{ id: string; family: string }> = [];
  for (const item of message.items as unknown[]) {
    const entry = item as { id?: unknown; family?: unknown } | null;
    if (entry && typeof entry.id === "string" && typeof entry.family === "string")
      items.push({ id: entry.id, family: entry.family });
  }
  return items;
}

/** One REQUEST_CANCELLED (window_closed) for each request, by the window's id. */
function writeWindowClosed(windowId: number, items: Array<{ id: string; family: string }>) {
  for (const item of items) {
    traceEmit(
      Signal.REQUEST_CANCELLED,
      {
        window_id: windowId,
        route_family: asEnum(
          RequestCancelledRouteFamily,
          item.family,
          RequestCancelledRouteFamily.OTHER,
        ),
        reason: RequestCancelledReason.WINDOW_CLOSED,
      },
      windowId,
    );
  }
}

/** The window closed: what its host cancelled when the page's ports died is written now. */
export function flushHeldRequests(windowId: number) {
  const items = unheard.get(windowId) ?? [];
  unheard.delete(windowId);
  writeWindowClosed(windowId, items);
}

/** The new page has loaded: what its host cancelled when the old page's ports died has no tag to
 *  write (sprint 697). */
export function dropHeldRequests(windowId: number) {
  unheard.delete(windowId);
}

/** A message from a window's host (sprint 697). `held_unheard`: its ports closed with no handshake
 *  and it cancelled these; written now if the window is already closed, else held until the window
 *  closes or its new page loads. `held_at_stop`: main asked the host to release what it holds as it
 *  stops; written now, with whatever was held for the window, and the host is killed. */
export function noteHostReport(
  windowId: number,
  host: HostProcess<string>,
  message: unknown,
  windowOpen: boolean,
) {
  const report = message as { type?: unknown; items?: unknown } | null;
  if (!report || typeof report !== "object") return;
  if (report.type === "held_unheard") {
    const items = heldItems(report);
    if (!windowOpen) writeWindowClosed(windowId, items);
    else unheard.set(windowId, [...(unheard.get(windowId) ?? []), ...items]);
  } else if (report.type === "held_at_stop") {
    flushHeldRequests(windowId);
    writeWindowClosed(windowId, heldItems(report));
    if (host.stopReason !== null) host.proc.kill();
  }
}
