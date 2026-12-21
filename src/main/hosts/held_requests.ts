// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import {
  RequestCancelledReason,
  RequestCancelledRouteFamily,
  Signal,
} from "../../shared/signals.gen";
import { traceEmit } from "../trace/trace";
import { asEnum } from "../trace/vocabulary_spellings";
import type { HostProcess } from "./host_process";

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

export function flushHeldRequests(windowId: number) {
  const items = unheard.get(windowId) ?? [];
  unheard.delete(windowId);
  writeWindowClosed(windowId, items);
}

export function dropHeldRequests(windowId: number) {
  unheard.delete(windowId);
}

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
