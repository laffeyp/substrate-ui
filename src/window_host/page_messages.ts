// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The messages between a page and the window host: the check of what a page posts, and the form of
// what it is sent.
//
// A message that fails its check is dropped: one with no route family the vocabulary names, a
// method the daemon does not route, a path that is not a path, a header or an event ID with a
// character HTTP refuses.

import type { IncomingHttpHeaders } from "node:http";
import { RequestTimedOutRouteFamily } from "../shared/signals.gen";
import type { StreamEnd } from "./requests";

export function endEvent(
  end: StreamEnd,
): { ev: "close" } | { ev: "error"; reason: string; timedOut?: number } | null {
  switch (end.kind) {
    case "close":
      return { ev: "close" };
    case "error":
      return { ev: "error", reason: end.reason };
    case "cancelled":
      return null;
    case "timeout":
      return {
        ev: "error",
        reason: `no response within ${end.deadlineMs} ms`,
        timedOut: end.deadlineMs,
      };
    case "failed":
      return end.status !== undefined ? { ev: "close" } : { ev: "error", reason: end.code };
  }
}

export const decodeBody = (body: Buffer): string => new TextDecoder().decode(body);

export function requestTarget(path: string): string {
  const url = new URL(path, "http://daemon.invalid");
  return url.pathname + url.search;
}

export function headerPairs(headers: IncomingHttpHeaders): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (const [name, value] of Object.entries(headers)) {
    if (Array.isArray(value)) for (const each of value) pairs.push([name, each]);
    else if (value !== undefined) pairs.push([name, value]);
  }
  return pairs;
}

export function exactBytes(body: Buffer): ArrayBuffer {
  return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer;
}

const FETCH_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

const FAMILIES: ReadonlySet<string> = new Set(Object.values(RequestTimedOutRouteFamily));

export function eventsEnd(
  end: StreamEnd,
): { ev: "ended"; fatal: boolean; reason: string; timedOut?: number } | null {
  switch (end.kind) {
    case "cancelled":
      return null;
    case "close":
      return { ev: "ended", fatal: false, reason: "closed" };
    case "error":
      return { ev: "ended", fatal: false, reason: end.reason };
    case "timeout":
      return {
        ev: "ended",
        fatal: false,
        reason: `no response within ${end.deadlineMs} ms`,
        timedOut: end.deadlineMs,
      };
    case "failed":
      return { ev: "ended", fatal: end.status !== undefined, reason: end.message };
  }
}

export interface EventsMessage {
  id: string;
  path: string;
  lastEventId: string;
}
export function eventsMessage(m: Record<string, unknown>): EventsMessage | null {
  const { id, path, lastEventId } = m;
  if (typeof id !== "string" || typeof path !== "string" || !path.startsWith("/")) return null;
  if (lastEventId !== undefined && typeof lastEventId !== "string") return null;
  const carried =
    typeof lastEventId === "string" && /^[\t\x20-\x7e\x80-\xff]*$/.test(lastEventId)
      ? lastEventId
      : "";
  return { id, path, lastEventId: carried };
}

function wellFormedHeaders(headers: unknown): headers is Record<string, string> {
  if (typeof headers !== "object" || headers === null || Array.isArray(headers)) return false;
  return Object.entries(headers).every(
    ([name, value]) =>
      /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) &&
      typeof value === "string" &&
      /^[\t\x20-\x7e\x80-\xff]*$/.test(value),
  );
}

export interface FetchMessage {
  id: string;
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string | undefined;
  timeoutMs: number | undefined;
  raw: boolean;
  family: string;
  survives: boolean;
}
export function fetchMessage(m: Record<string, unknown>): FetchMessage | null {
  const { id, method, path, headers, body, timeoutMs, raw, family, survives } = m;
  if (raw !== undefined && typeof raw !== "boolean") return null;
  if (typeof family !== "string" || !FAMILIES.has(family) || typeof survives !== "boolean")
    return null;
  if (
    typeof id !== "string" ||
    typeof method !== "string" ||
    !FETCH_METHODS.has(method) ||
    typeof path !== "string" ||
    !path.startsWith("/")
  )
    return null;
  if (headers !== undefined && !wellFormedHeaders(headers)) return null;
  if (body !== undefined && typeof body !== "string") return null;
  if (
    timeoutMs !== undefined &&
    !(typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0)
  )
    return null;
  return {
    id,
    method,
    path,
    headers: headers ?? {},
    body,
    timeoutMs,
    raw: raw === true,
    family,
    survives,
  };
}
