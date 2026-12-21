// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// src/renderer/transport/pane_port_client.ts — the SubstrateClient over a pane's port to its window
// host (sprint 681).
//
// In the Electron shell a pane's record stream does not run in the page. The page posts the request
// on the pane's MessagePort; the window host (src/window_host/page_link.ts) carries it to the
// daemon over daemon.sock and posts back what an `EventSource` gives: open, each envelope, then
// close or error. The controller sees the same StreamHandlers calls it saw before.
//
// How the port arrives: the pane registry tells main a pane opened (`native.paneLink`, sprint 685);
// main makes a channel to the window's host and posts the other end to the page; the preload hands
// it over with `window.postMessage({ hostPort: { link: "pane", window, pane } }, "*", [port])`
// (src/preload/index.ts, sprint 679). The port can arrive after the pane's first call, so a request
// made before it waits in a queue and is sent when the port arrives; a stream cancelled before then
// is dropped from the queue and never sent.
//
// `streamRecord` moved in sprint 681 and `streamRecordByPath` in sprint 687: both run in the window
// host. `fetchJson` moved in sprint 688: the page posts `{ op: "fetch", ... }` and reads the answer
// as a `Response` is read. The `detail` of a failed connect is Chromium's own text, "Failed to
// fetch", which the host's failure carries; a `timeoutMs` is a deadline, as `FetchOpts` documents
// it, and ends as `failureClass: "timeout"`.
//
// Sprint 692: every request has a deadline and a pane's close cancels what only reads
// (src/renderer/transport/route_family.ts holds the table with its grounds). The deadline starts at
// the call: a request made before the port arrives waits in `queue` under a timer of its own, and
// when the port comes the host is told what is left of it. A request that passes its deadline
// answers `failureClass: "timeout"` and writes REQUEST_TIMED_OUT; one a pane's close cancels
// answers `failureClass: "cancelled"` and writes REQUEST_CANCELLED, from the host's own account of
// what it cancelled (`{ ev: "closed", cancelled }`), so the tag is evidence that the host acted. A
// request that can change the daemon's state (`completesOnClose`) is not cancelled: ⌘W posts `/end`
// and drops the pane in one tick, and the end must be answered.

import type {
  FetchOpts,
  FetchResult,
  StreamHandlers,
  SubstrateClient,
  Unsubscribe,
} from "./substrate_client";
import { emit } from "../instrumentation/signal_emitter";
import {
  cancelledFamily,
  completesOnClose,
  deadlineOf,
  routeFamily,
  type RouteFamily,
} from "./route_family";
import {
  RequestCancelledReason,
  RequestTimedOutRouteFamily,
  Signal,
} from "../vocabulary/signals.gen";
import type { RecordEnvelope } from "../controller/record_view/record_types";

type ToHost =
  | { op: "stream"; id: string; session: string; since: number }
  | { op: "stream_path"; id: string; root: string; since: number }
  | { op: "cancel"; id: string }
  | { op: "close" }
  | {
      op: "fetch";
      id: string;
      method: string;
      path: string;
      headers: Record<string, string>;
      body: string | undefined;
      timeoutMs: number | undefined;
      family: RouteFamily;
      survives: boolean;
    };

interface FromHost {
  id?: unknown;
  ev?: unknown;
  envelopes?: unknown;
  status?: unknown;
  text?: unknown;
  failure?: unknown;
  detail?: unknown;
  cancelled?: unknown;
  timedOut?: unknown;
}

const HostAnswer = { Response: "response", Failed: "failed" } as const;
const HostFailure = { Network: "network", Timeout: "timeout", Cancelled: "cancelled" } as const;
const HostClosed = "closed";
const FAMILIES: ReadonlySet<string> = new Set(Object.values(RequestTimedOutRouteFamily));
export const CLOSE_ACK_BOUND_MS = 5_000;

const FAILED_TO_FETCH_DETAIL = "Failed to fetch";
const FAILED_TO_FETCH: FromHost = {
  ev: HostAnswer.Failed,
  failure: HostFailure.Network,
  detail: FAILED_TO_FETCH_DETAIL,
};

function readAnswer<T>(m: FromHost): FetchResult<T> {
  if (m.ev === HostAnswer.Failed || typeof m.status !== "number" || typeof m.text !== "string")
    return unanswered(m);
  if (m.status < 200 || m.status > 299) return refusal(m.status, m.text);
  return readBody<T>(m.status, m.text);
}

function unanswered(m: FromHost): FetchResult<never> {
  const failure = m.ev === HostAnswer.Failed ? m.failure : undefined;
  const failureClass =
    failure === HostFailure.Timeout
      ? "timeout"
      : failure === HostFailure.Cancelled
        ? "cancelled"
        : "network";
  return {
    ok: false,
    status: 0,
    failureClass,
    detail: typeof m.detail === "string" ? m.detail : FAILED_TO_FETCH_DETAIL,
  };
}

function refusal(status: number, bodyText: string): FetchResult<never> {
  let failureClass = "http_error";
  let detail = bodyText;
  try {
    const fields = (JSON.parse(bodyText) ?? {}) as {
      failure_class?: unknown;
      detail?: unknown;
      error?: unknown;
    };
    if (typeof fields.failure_class === "string") failureClass = fields.failure_class;
    if (typeof fields.detail === "string") detail = fields.detail;
    else if (typeof fields.error === "string") detail = fields.error;
  } catch {}
  return { ok: false, status, failureClass, detail };
}

function readBody<T>(status: number, bodyText: string): FetchResult<T> {
  if (!bodyText) return { ok: true, data: null as unknown as T };
  try {
    return { ok: true, data: JSON.parse(bodyText) as T };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { ok: false, status, failureClass: "json_parse", detail };
  }
}

const clients = new Map<number, ElectronSubstrateClient>();
let listening = false;

function listenForPorts(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("message", (ev: MessageEvent) => {
    if (ev.source !== window || ev.ports.length !== 1) return;
    const meta = (ev.data as { hostPort?: { link?: unknown; pane?: unknown } } | null)?.hostPort;
    if (!meta || meta.link !== "pane" || typeof meta.pane !== "number") return;
    clients.get(meta.pane)?.setPort(ev.ports[0]);
  });
}

export function releasePaneClient(paneId: number): void {
  const client = clients.get(paneId);
  if (!client) return;
  clients.delete(paneId);
  client.close();
}

interface OpenStream {
  handlers: StreamHandlers;
  timer: ReturnType<typeof setTimeout> | null;
}

interface HeldFetch {
  resolve(m: FromHost): void;
  family: RouteFamily;
  deadlineMs: number | null;
  calledAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const timedOutAnswer = (what: string, deadlineMs: number): FromHost => ({
  ev: HostAnswer.Failed,
  failure: HostFailure.Timeout,
  detail: `timed out after ${deadlineMs} ms (${what})`,
});
const CANCELLED: FromHost = {
  ev: HostAnswer.Failed,
  failure: HostFailure.Cancelled,
  detail: "cancelled: the pane closed",
};

export class ElectronSubstrateClient implements SubstrateClient {
  private port: MessagePort | null = null;
  private queue: ToHost[] = [];
  private readonly streams = new Map<string, OpenStream>();
  private readonly fetches = new Map<string, HeldFetch>();
  private closing = false;
  private awaitingClosed = false;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private nextId = 0;

  constructor(readonly paneId: number) {
    clients.set(paneId, this);
    listenForPorts();
  }

  async fetchJson<T>(path: string, opts: FetchOpts = {}): Promise<FetchResult<T>> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    const id = `f${++this.nextId}`;
    const method = opts.method ?? "GET";
    const family = routeFamily(path);
    const deadlineMs = deadlineOf(family, opts.timeoutMs);
    const calledAt = Date.now();
    const answered = new Promise<FromHost>((resolve) => {
      this.fetches.set(id, { resolve, family, deadlineMs, calledAt, timer: null });
    });
    const message: ToHost = {
      op: "fetch",
      id,
      method,
      path,
      headers,
      body,
      timeoutMs: deadlineMs ?? undefined,
      family,
      survives: completesOnClose(method, path),
    };
    if (this.port) this.port.postMessage(message);
    else {
      this.queue.push(message);
      const held = this.fetches.get(id);
      if (held && deadlineMs !== null)
        held.timer = setTimeout(() => this.expireQueued(id, `${method} ${family}`), deadlineMs);
    }
    return readAnswer<T>(await answered);
  }

  private expireQueued(id: string, what: string): void {
    const held = this.fetches.get(id);
    if (!held) return;
    this.fetches.delete(id);
    const waiting = this.queue.findIndex((m) => m.op === "fetch" && m.id === id);
    if (waiting >= 0) this.queue.splice(waiting, 1);
    const deadline = held.deadlineMs ?? 0;
    this.writeTimedOut(held.family, deadline);
    held.resolve(timedOutAnswer(`${what}, no link to the window host`, deadline));
  }

  private writeTimedOut(family: RouteFamily, deadlineMs: number): void {
    emit(
      Signal.REQUEST_TIMED_OUT,
      { pane_id: this.paneId, route_family: family, deadline_ms: deadlineMs },
      { pane_id: this.paneId },
    );
  }

  streamRecordByPath(recordRoot: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe {
    return this.openStream({ op: "stream_path", root: recordRoot, since: sinceSeq }, handlers);
  }

  streamRecord(sessionId: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe {
    return this.openStream({ op: "stream", session: sessionId, since: sinceSeq }, handlers);
  }

  private openStream(
    request:
      | { op: "stream"; session: string; since: number }
      | { op: "stream_path"; root: string; since: number },
    handlers: StreamHandlers,
  ): Unsubscribe {
    const id = `s${++this.nextId}`;
    const stream: OpenStream = { handlers, timer: null };
    this.streams.set(id, stream);
    this.post({ ...request, id });
    if (!this.port) {
      const deadlineMs = deadlineOf(RequestTimedOutRouteFamily.STREAM);
      if (deadlineMs !== null)
        stream.timer = setTimeout(() => this.expireQueuedStream(id, deadlineMs), deadlineMs);
    }
    return () => {
      if (stream.timer) clearTimeout(stream.timer);
      if (!this.streams.delete(id)) return;
      const waiting = this.queue.findIndex(
        (m) => (m.op === "stream" || m.op === "stream_path") && m.id === id,
      );
      if (waiting >= 0) this.queue.splice(waiting, 1);
      else this.post({ op: "cancel", id });
    };
  }

  private expireQueuedStream(id: string, deadlineMs: number): void {
    const stream = this.streams.get(id);
    if (!stream) return;
    this.streams.delete(id);
    const waiting = this.queue.findIndex(
      (m) => (m.op === "stream" || m.op === "stream_path") && m.id === id,
    );
    if (waiting >= 0) this.queue.splice(waiting, 1);
    this.writeTimedOut(RequestTimedOutRouteFamily.STREAM, deadlineMs);
    stream.handlers.onError?.(new Error(`no link to the window host within ${deadlineMs} ms`));
  }

  setPort(port: MessagePort): void {
    if (this.port) this.drop(this.port, "the pane's link was replaced");
    this.port = port;
    port.onmessage = (ev: MessageEvent<FromHost>) => {
      if (this.port === port) this.receive(ev.data);
    };
    port.addEventListener("close", () => {
      if (this.port === port) this.drop(port, "the window host's port closed");
    });
    const waiting = this.queue;
    this.queue = [];
    for (const message of waiting) {
      const sent = this.leaveQueue(message);
      if (sent) port.postMessage(sent);
    }
  }

  private leaveQueue(message: ToHost): ToHost | null {
    if (message.op === "stream" || message.op === "stream_path") {
      const stream = this.streams.get(message.id);
      if (stream?.timer) {
        clearTimeout(stream.timer);
        stream.timer = null;
      }
      return message;
    }
    if (message.op !== "fetch") return message;
    const held = this.fetches.get(message.id);
    if (!held) return null;
    if (held.timer) {
      clearTimeout(held.timer);
      held.timer = null;
    }
    if (held.deadlineMs === null) return message;
    const left = held.deadlineMs - (Date.now() - held.calledAt);
    if (left <= 0) {
      this.expireQueued(message.id, `${message.method} ${held.family}`);
      return null;
    }
    return { ...message, timeoutMs: left };
  }

  close(): void {
    for (const stream of this.streams.values()) if (stream.timer) clearTimeout(stream.timer);
    this.streams.clear();
    if (!this.port) {
      this.queue = [];
      for (const [id, held] of [...this.fetches]) {
        if (held.timer) clearTimeout(held.timer);
        this.fetches.delete(id);
        this.writeCancelled(held.family);
        held.resolve(CANCELLED);
      }
      return;
    }
    this.closing = true;
    this.awaitingClosed = true;
    const port = this.port;
    this.closeTimer = setTimeout(() => {
      if (this.port === port) this.drop(port, "the pane closed (the host did not answer)");
    }, CLOSE_ACK_BOUND_MS);
    port.postMessage({ op: "close" } satisfies ToHost);
  }

  private writeCancelled(family: RouteFamily): void {
    emit(
      Signal.REQUEST_CANCELLED,
      {
        pane_id: this.paneId,
        route_family: cancelledFamily(family),
        reason: RequestCancelledReason.PANE_CLOSED,
      },
      { pane_id: this.paneId },
    );
  }

  private post(message: ToHost): void {
    if (this.port) this.port.postMessage(message);
    else this.queue.push(message);
  }

  private drop(port: MessagePort, why: string): void {
    this.port = null;
    port.onmessage = null;
    try {
      port.close();
    } catch {}
    const ended = [...this.streams.values()];
    for (const stream of ended) if (stream.timer) clearTimeout(stream.timer);
    this.streams.clear();
    this.queue = [];
    const unanswered = [...this.fetches.values()];
    for (const held of unanswered) if (held.timer) clearTimeout(held.timer);
    this.fetches.clear();
    this.closing = false;
    this.awaitingClosed = false;
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    for (const held of unanswered) held.resolve(FAILED_TO_FETCH);
    for (const stream of ended) stream.handlers.onError?.(new Error(why));
  }

  private deliver(id: string, stream: OpenStream, envelopes: unknown): void {
    if (!Array.isArray(envelopes)) return;
    for (const envelope of envelopes as RecordEnvelope[]) {
      if (this.streams.get(id) !== stream) return;
      try {
        stream.handlers.onEnvelope(envelope);
      } catch (err) {
        reportError(err);
      }
    }
  }

  private receive(m: FromHost): void {
    if (m?.ev === HostClosed) {
      this.receiveClosed(m);
      return;
    }
    const id = m?.id;
    if (typeof id !== "string") return;
    if (m.ev === HostAnswer.Response || m.ev === HostAnswer.Failed) this.answerFetch(id, m);
    else this.receiveStream(id, m);
  }

  private receiveClosed(m: FromHost): void {
    if (!this.awaitingClosed) return;
    this.awaitingClosed = false;
    const listed = Array.isArray(m.cancelled)
      ? (m.cancelled as Array<{ id?: unknown; family?: unknown }>)
      : [];
    for (const entry of listed) this.cancelOne(entry);
    if (this.fetches.size === 0 && this.port) this.drop(this.port, "the pane closed");
  }

  private cancelOne(entry: { id?: unknown; family?: unknown }): void {
    if (typeof entry?.family !== "string" || !FAMILIES.has(entry.family)) return;
    this.writeCancelled(entry.family as RouteFamily);
    const held = typeof entry.id === "string" ? this.fetches.get(entry.id) : undefined;
    if (held && typeof entry.id === "string") {
      this.fetches.delete(entry.id);
      held.resolve(CANCELLED);
    }
  }

  private receiveStream(id: string, m: FromHost): void {
    const stream = this.streams.get(id);
    if (!stream) return;
    if (m.ev === "envelopes") {
      this.deliver(id, stream, m.envelopes);
      return;
    }
    if (m.ev === "close" || m.ev === "error") this.streams.delete(id);
    if (m.ev === "error" && typeof m.timedOut === "number")
      this.writeTimedOut(RequestTimedOutRouteFamily.STREAM, m.timedOut);
    callHandler(stream.handlers, m);
  }

  private answerFetch(id: string, m: FromHost): void {
    const held = this.fetches.get(id);
    if (!held) return;
    this.fetches.delete(id);
    if (m.ev === HostAnswer.Failed && m.failure === HostFailure.Timeout)
      this.writeTimedOut(held.family, held.deadlineMs ?? 0);
    held.resolve(m);
    if (this.closing && !this.awaitingClosed && this.fetches.size === 0 && this.port)
      this.drop(this.port, "the pane closed");
  }
}

function callHandler(handlers: StreamHandlers, m: FromHost): void {
  switch (m.ev) {
    case "open":
      handlers.onOpen?.();
      break;
    case "close":
      handlers.onClose?.();
      break;
    case "error":
      handlers.onError?.(new Error("the record stream dropped"));
      break;
  }
}
