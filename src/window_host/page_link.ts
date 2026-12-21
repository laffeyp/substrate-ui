// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One link of the window's page: the requests and streams the page asks for over a port, carried to
// the daemon, and their answers posted back. A pane has a link, and the window has one of its own.
//
// What the page posts, each with an `id` the answers carry:
//   fetch        one request: `method`, `path`, `headers`, `body`, `timeoutMs` (none for a held
//                request), `raw`, `family` (its route family) and `survives`. Answered by
//                `response`, with `text`, or with `headers` and `bytes` when `raw`; or by `failed`,
//                whose `failure` is `network` or `timeout`.
//   stream       a session's record stream from `since`; `stream_path` is a record's by its folder.
//                Answered by `open`, `envelopes` (those of one read of the socket, in order), then
//                `close` or `error`.
//   events       an event stream by its path, as an `EventSource` opens it, one connection for each
//                post: `open`, `events`, `retry`, `id`, then `ended`. `fatal` is an answer an
//                `EventSource` does not reconnect after.
//   cancel       ends the request or stream of that `id`. Nothing is posted for it.
//   close        the pane is closing: answered by `closed`, with what was cancelled.
//   ping         answered by `pong`.
//
// A request that `survives` can change the daemon's state, so a pane's close leaves it running: a
// pane posts its session's end and closes in one tick, and the daemon must get the end. The close
// of the window's own link, and the host's stop, cancel everything.

import { RequestTimedOutRouteFamily } from "../shared/signals.gen";
import type { HostPort } from "./host_port";
import { Cancelled } from "./operation";
import {
  decodeBody,
  endEvent,
  eventsEnd,
  eventsMessage,
  exactBytes,
  fetchMessage,
  headerPairs,
  requestTarget,
  type EventsMessage,
  type FetchMessage,
} from "./page_messages";
import {
  recordEventsPath,
  sessionEventsPath,
  type DaemonLike,
  type StreamHandle,
} from "./requests";

export const NO_DEADLINE_MS = 2 ** 31 - 1;

const STREAM_OPEN_DEADLINE_MS = 30_000;

export interface HeldRequest {
  id: string;
  family: string;
}
const linkStoppers = new Set<() => HeldRequest[]>();
export function heldAtStop(): HeldRequest[] {
  return [...linkStoppers].flatMap((stop) => stop());
}

interface HeldFetch {
  abort: AbortController;
  family: string;
  survives: boolean;
}

const NETWORK_DETAIL = "Failed to fetch";

export function serveLink(
  port: HostPort,
  daemon: DaemonLike,
  onClosed: (unheard: HeldRequest[]) => void,
  isWindow = false,
) {
  interface OpenStream {
    handle: StreamHandle | null;
    batch: unknown[];
    scheduled: boolean;
    dropped: boolean;
  }
  const streams = new Map<string, OpenStream>();
  const fetches = new Map<string, HeldFetch>();
  const post = (message: unknown): void => {
    try {
      port.postMessage(message);
    } catch {}
  };
  const drop = (stream: OpenStream, why: string): void => {
    stream.dropped = true;
    stream.batch = [];
    stream.handle?.cancel(why);
  };
  const fetchOne = (m: FetchMessage): void => {
    const { id, method, headers, body, timeoutMs, raw, family, survives } = m;
    let target: string;
    try {
      target = requestTarget(m.path);
    } catch {
      post({ id, ev: "failed", failure: "network", detail: NETWORK_DETAIL });
      return;
    }
    const abort = new AbortController();
    fetches.set(id, { abort, family, survives });
    const answer = (result: Awaited<ReturnType<DaemonLike["request"]>>): void => {
      fetches.delete(id);
      switch (result.kind) {
        case "response":
          if (raw)
            post({
              id,
              ev: "response",
              status: result.status,
              statusText: result.statusText,
              headers: headerPairs(result.headers),
              bytes: exactBytes(result.body),
            });
          else post({ id, ev: "response", status: result.status, text: decodeBody(result.body) });
          break;
        case "timeout":
          post({
            id,
            ev: "failed",
            failure: "timeout",
            detail: `timed out after ${result.deadlineMs} ms (${method} ${m.path})`,
          });
          break;
        case "cancelled":
          break;
        case "failed":
          post({ id, ev: "failed", failure: "network", detail: NETWORK_DETAIL });
          break;
      }
    };
    daemon
      .request({
        path: target,
        method,
        headers,
        body,
        deadlineMs: timeoutMs ?? NO_DEADLINE_MS,
        signal: abort.signal,
      })
      .then(answer, () =>
        answer({ kind: "failed", code: "request threw", message: "the request threw", retries: 0 }),
      );
  };
  const openEvents = ({ id, path, lastEventId }: EventsMessage): void => {
    let target: string;
    try {
      target = requestTarget(path);
    } catch {
      post({ id, ev: "ended", fatal: false, reason: "the path is not a URL" });
      return;
    }
    const stream: OpenStream = { handle: null, batch: [], scheduled: false, dropped: false };
    const flush = (): void => {
      stream.scheduled = false;
      if (stream.dropped || stream.batch.length === 0) return;
      const events = stream.batch;
      stream.batch = [];
      post({ id, ev: "events", events });
    };
    streams.set(id, stream);
    stream.handle = daemon.openStream({
      path: target,
      openDeadlineMs: STREAM_OPEN_DEADLINE_MS,
      events: { lastEventId },
      handlers: {
        onOpen: () => post({ id, ev: "open" }),
        onEnvelope: () => undefined,
        onEvent: (event) => {
          stream.batch.push({ type: event.type, data: event.data, lastEventId: event.lastEventId });
          if (!stream.scheduled) {
            stream.scheduled = true;
            queueMicrotask(flush);
          }
        },
        onRetry: (ms) => {
          flush();
          if (!stream.dropped) post({ id, ev: "retry", ms });
        },
        onId: (moved) => {
          flush();
          if (!stream.dropped) post({ id, ev: "id", lastEventId: moved });
        },
        onEnd: (end) => {
          flush();
          streams.delete(id);
          const over = eventsEnd(end);
          if (over) post({ id, ...over });
        },
      },
    });
  };
  port.on("message", (ev) => {
    const m = ev.data as {
      op?: string;
      id?: unknown;
      t?: number;
      session?: unknown;
      root?: unknown;
      since?: unknown;
    } | null;
    if (!m) return;
    if (m.op === "ping") post({ ev: "pong", id: m.id, t: m.t, pid: process.pid });
    else if (m.op === "fetch") {
      const request = fetchMessage(m);
      if (request && !fetches.has(request.id)) fetchOne(request);
    } else if (m.op === "stream" || m.op === "stream_path") {
      const by = m.op === "stream" ? m.session : m.root;
      if (
        typeof m.id !== "string" ||
        typeof by !== "string" ||
        by === "" ||
        !Number.isSafeInteger(m.since) ||
        streams.has(m.id)
      )
        return;
      const id = m.id;
      const since = m.since as number;
      const stream: OpenStream = { handle: null, batch: [], scheduled: false, dropped: false };
      const flush = (): void => {
        stream.scheduled = false;
        if (stream.dropped || stream.batch.length === 0) return;
        const envelopes = stream.batch;
        stream.batch = [];
        post({ id, ev: "envelopes", envelopes });
      };
      streams.set(id, stream);
      stream.handle = daemon.openStream({
        path: m.op === "stream" ? sessionEventsPath(by, since) : recordEventsPath(by, since),
        openDeadlineMs: STREAM_OPEN_DEADLINE_MS,
        handlers: {
          onOpen: () => post({ id, ev: "open" }),
          onEnvelope: (envelope) => {
            stream.batch.push(envelope);
            if (!stream.scheduled) {
              stream.scheduled = true;
              queueMicrotask(flush);
            }
          },
          onEnd: (end) => {
            flush();
            streams.delete(id);
            const event = endEvent(end);
            if (event) post({ id, ...event });
          },
        },
      });
    } else if (m.op === "events") {
      const event = eventsMessage(m);
      if (event && !streams.has(event.id)) openEvents(event);
    } else if (m.op === "cancel" && typeof m.id === "string") {
      const stream = streams.get(m.id);
      streams.delete(m.id);
      if (stream) drop(stream, "cancelled by its pane");
      const request = fetches.get(m.id);
      if (request) request.abort.abort(new Cancelled("cancelled by its caller"));
    } else if (m.op === "close") {
      post({ ev: "closed", cancelled: cancelHeld(false, "the pane closed") });
    }
  });
  function cancelHeld(everything: boolean, why: string): Array<{ id: string; family: string }> {
    const cancelled: Array<{ id: string; family: string }> = [];
    for (const [id, held] of [...fetches]) {
      if (held.survives && !everything) continue;
      fetches.delete(id);
      held.abort.abort(new Cancelled(why));
      cancelled.push({ id, family: held.family });
    }
    for (const [id, stream] of [...streams]) {
      streams.delete(id);
      drop(stream, why);
      cancelled.push({ id, family: RequestTimedOutRouteFamily.STREAM });
    }
    return cancelled;
  }
  const stopper = (): HeldRequest[] => cancelHeld(true, "the window host stopped");
  linkStoppers.add(stopper);
  port.on("close", () => {
    linkStoppers.delete(stopper);
    onClosed(cancelHeld(isWindow, isWindow ? "the window closed" : "the pane's port closed"));
  });
  port.start();
}
