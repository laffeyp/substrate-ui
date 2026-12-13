// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/transport/window_link.ts — the page's end of its window's link to the window host (sprint
// 690).
//
// In the Electron shell the window's own requests (the editor's files, diffs and searches, the
// sign-in card, the bars: the requests that belong to no pane) do not run in the page. The page
// posts each on the window-level port, which main made at sprint 689 and the preload hands over as
// `{ hostPort: { link: "window", window } }`; the window host sends it to the daemon over
// daemon.sock and answers with the status, the reason phrase, the headers and the body's bytes. The
// page builds a `Response` from them, so a caller reads `ok`, `status`, `statusText`, `headers`,
// `text()`, `json()` and `arrayBuffer()` as it read `fetch`'s.
//
// The port can arrive after the page's first request: a request made before it waits in a queue and
// is sent when the port arrives, as `ElectronSubstrateClient` queues before a pane's port
// (web/transport/pane_port_client.ts). The listener is installed when this module loads, which is
// before the page's scripts finish, and main posts the port when the page has loaded. As for a
// pane's port, the page takes it only from an event whose `source` is this window, that carries
// exactly one port and names the window link.
//
// Sprint 691: the window's event streams (`daemonEvents`, web/transport/daemon_requests.ts) run on
// the same port. `openWindowEvents` posts `{ op: "events" }`; the host answers with `open`, batches
// of `events`, `retry`, `id` and a last `ended` (electron/window_host/ main.ts). It tells the
// caller each and holds no reconnect state: reconnecting is the caller's, as it is an
// `EventSource`'s own. A port that closes under an open stream ends it as a stream that was cut
// ends: not fatal.
//
// Sprint 692: every request has a deadline, which starts at the call (web/transport/route_family.ts
// holds the table and its grounds). A request made before the port arrives waits in `queue` under a
// timer of its own and, when the port comes, the host is told what is left of its deadline. One
// that passes it while queued leaves the queue unsent and rejects with a `TimeoutError`, as `fetch`
// does for `AbortSignal.timeout`; one the host times out rejects the same way. An event stream's
// open waits under the stream family's open deadline and ends as a stream that could not open ends
// (`onEnded`, not fatal), so the page reconnects. The queue is observable: `windowLinkObserver` is
// told when a request enters it and how it leaves, and is on `window.__windowLinkObserver` so a
// gate's tracker can wrap its two methods (harness/library/request_tracker_page_script.ts reads a
// request as the port takes it, and a queued one is not yet taken). A window-level request belongs
// to no pane, so REQUEST_TIMED_OUT and REQUEST_CANCELLED name its window, not a pane (sprint 696,
// vocabulary 0.78): `window_id`, taken from the port's own meta, and no `pane_id`. A request that
// passes its deadline while it waits for the port, before any meta has named the window, carries
// `window_id: null`; the record's own window id (main stamps it) names the window.
// REQUEST_TIMED_OUT is written when a request's deadline passes, in the queue or in the host, and
// when an event stream's open does. REQUEST_CANCELLED (reason `aborted`) is written when the caller
// aborts a request, sent or still queued; an event stream its owner cancels is an end, not a
// cancellation, and writes nothing, as a pane's unsubscribed stream writes nothing. The typed
// rejection is the caller's answer as before.
//
// A request the caller aborts is cancelled in the host (`{ op: "cancel" }`) and rejects with the
// signal's reason, as `fetch`'s does. A request the host cannot answer, because its port closed or
// the daemon could not be reached, rejects with `TypeError("Failed to fetch")`, which is what
// Chromium's `fetch` rejects with when it cannot reach the server.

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

/** The host's answer tags for a request and its timeout kind (electron/window_host/main.ts posts
 * them). */
const HostAnswer = { Failed: "failed" } as const;
const HostFailure = { Timeout: "timeout" } as const;

/** What the page posts to the window's host: the `fetch` op `electron/window_host/main.ts` reads,
 * with `raw` set, the `events` op, and the cancel of either. */
type ToHost =
  | {
      op: "fetch";
      id: string;
      method: string;
      path: string;
      headers: Record<string, string>;
      body: string | undefined;
      timeoutMs: number | undefined;
      raw: true;
      family: RequestTimedOutRouteFamily;
      survives: boolean;
    }
  | { op: "events"; id: string; path: string; lastEventId: string }
  | { op: "cancel"; id: string };

/** What the host posts for a request or an event stream. */
interface FromHost {
  id?: unknown;
  ev?: unknown;
  failure?: unknown;
  status?: unknown;
  statusText?: unknown;
  headers?: unknown;
  bytes?: unknown;
  events?: unknown;
  ms?: unknown;
  lastEventId?: unknown;
  fatal?: unknown;
  reason?: unknown;
  timedOut?: unknown;
}

/** One event of an event stream, as the host read it. */
export interface WindowEvent {
  type: string;
  data: string;
  lastEventId: string;
}

/** What an event stream tells its caller, in the order the host posts. `onEnded` is last, once. */
export interface WindowEventsHandlers {
  onOpen(): void;
  onEvents(events: WindowEvent[]): void;
  onRetry(ms: number): void;
  /** The stream's last event ID moved with no event (a blank line after an `id` field). */
  onId(lastEventId: string): void;
  /** `fatal`: an answer an `EventSource` does not reconnect after. Not fatal: the stream was cut,
   * or never opened. */
  onEnded(fatal: boolean, reason: string): void;
}

/** The methods the host sends (`FETCH_METHODS`, electron/window_host/main.ts): any other it drops
 * without an answer. */
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
/** Statuses whose `Response` has no body: `new Response(bytes, { status: 204 })` throws. */
const NULL_BODY_STATUS = new Set([101, 204, 205, 304]);
/** Header names are RFC 9110 tokens and values carry no control character other than a tab (the
 * host's own rule). */
const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const FIELD_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;
/** What `fetch` sends as the `Content-Type` of a string body that names none. */
const TEXT_BODY_TYPE = "text/plain;charset=UTF-8";

const FAILED_TO_FETCH = "Failed to fetch";

interface Pending {
  settle: (m: FromHost | null) => void;
  /** True once its message went out on a port; a queued one is dropped from the queue on abort and
   * never sent. */
  sent: boolean;
  /** The deadline from the call in ms (null: none), when the call was made, and the timer that runs
   * while the request is queued. */
  deadlineMs: number | null;
  calledAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  /** Ends the request with its deadline passed while it waited for the port. */
  expire: () => void;
}

/** The queue's observers. The module calls these through the object, so a wrapper installed on
 * `window.__windowLinkObserver` sees every call. */
export interface WindowLinkObserver {
  /** A request or an event stream's open entered the queue: the port has not arrived. */
  queued: (id: string, op: "fetch" | "events", method: string, path: string) => void;
  /** It left the queue: `sent` (the port arrived), `timeout` (its deadline passed first), `aborted`
   * (its caller cancelled first). */
  dequeued: (id: string, how: "sent" | "timeout" | "aborted") => void;
}

export const windowLinkObserver: WindowLinkObserver = {
  queued: () => undefined,
  dequeued: () => undefined,
};

let port: MessagePort | null = null;
/** The window's id, as the window-level port's meta named it; null until the first port arrives.
 * The tags a window's requests write carry it. */
let windowId: number | null = null;
/** Messages posted before the port arrived, in order. */
let queue: ToHost[] = [];
const pending = new Map<string, Pending>();
/** The event streams the page holds, by id: `sent` is true once the open went out on a port. */
const eventStreams = new Map<
  string,
  { handlers: WindowEventsHandlers; sent: boolean; timer: ReturnType<typeof setTimeout> | null }
>();
let nextId = 0;
let listening = false;

/** REQUEST_TIMED_OUT for a window-level request or stream open: the window, no pane. */
function writeTimedOut(family: RouteFamily, deadlineMs: number): void {
  emit(Signal.REQUEST_TIMED_OUT, {
    window_id: windowId,
    route_family: family,
    deadline_ms: deadlineMs,
  });
}

/** REQUEST_CANCELLED for a window-level request its caller aborted. */
function writeAborted(family: RouteFamily): void {
  emit(Signal.REQUEST_CANCELLED, {
    window_id: windowId,
    route_family: cancelledFamily(family),
    reason: RequestCancelledReason.ABORTED,
  });
}

function post(message: ToHost): void {
  if (port) {
    port.postMessage(message);
    if (message.op === "fetch") {
      const entry = pending.get(message.id);
      if (entry) entry.sent = true;
    }
    if (message.op === "events") {
      const entry = eventStreams.get(message.id);
      if (entry) entry.sent = true;
    }
  } else queue.push(message);
}

/** A queued message as it goes out when the port arrives: its timer stops, the observer hears it
 *  left, and a request carries what is left of its deadline. Null when its deadline had passed (it
 *  was ended instead). */
function leaveQueue(message: ToHost): ToHost | null {
  if (message.op === "cancel") return message;
  const id = message.id;
  if (message.op === "events") {
    const entry = eventStreams.get(id);
    if (!entry) return null;
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    windowLinkObserver.dequeued(id, "sent");
    return message;
  }
  const entry = pending.get(id);
  if (!entry) return null;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  if (entry.deadlineMs === null) {
    windowLinkObserver.dequeued(id, "sent");
    return message;
  }
  const left = entry.deadlineMs - (Date.now() - entry.calledAt);
  if (left <= 0) {
    entry.expire();
    return null;
  }
  windowLinkObserver.dequeued(id, "sent");
  return { ...message, timeoutMs: left };
}

/** A port that closed or was replaced: the requests it held never answer, and fail as a request the
 *  daemon dropped fails. Requests still queued stay for the next port. */
function drop(gone: MessagePort): void {
  gone.onmessage = null;
  try {
    gone.close();
  } catch {
    /* already closed */
  }
  if (port === gone) port = null;
  const held = [...pending.values()].filter((entry) => entry.sent);
  for (const entry of held) entry.settle(null);
  for (const [id, entry] of [...eventStreams]) {
    if (!entry.sent) continue;
    eventStreams.delete(id);
    entry.handlers.onEnded(false, "the window host's port closed");
  }
}

/** The events of a host message that are events: a type, data and last event ID, each a string. */
function wellFormedEvents(raw: unknown): WindowEvent[] {
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).filter((e): e is WindowEvent => {
    const x = e as Partial<WindowEvent> | null;
    return (
      !!x &&
      typeof x.type === "string" &&
      typeof x.data === "string" &&
      typeof x.lastEventId === "string"
    );
  });
}

/** A stream the host ended because its open passed the deadline writes REQUEST_TIMED_OUT (the
 * host's `ended` names the deadline). */
function writeStreamTimeout(m: FromHost): void {
  if (typeof m.timedOut === "number") writeTimedOut(RequestTimedOutRouteFamily.STREAM, m.timedOut);
}

/** One event stream's message from the host, to its handlers. */
function receiveEvents(id: string, m: FromHost): boolean {
  const entry = eventStreams.get(id);
  if (!entry) return false;
  const { handlers } = entry;
  switch (m.ev) {
    case "open":
      handlers.onOpen();
      break;
    case "events":
      handlers.onEvents(wellFormedEvents(m.events));
      break;
    case "retry":
      if (typeof m.ms === "number") handlers.onRetry(m.ms);
      break;
    case "id":
      if (typeof m.lastEventId === "string") handlers.onId(m.lastEventId);
      break;
    case "ended":
      eventStreams.delete(id);
      writeStreamTimeout(m);
      handlers.onEnded(m.fatal === true, typeof m.reason === "string" ? m.reason : "");
      break;
  }
  return true;
}

function setPort(next: MessagePort, window: unknown): void {
  if (port) drop(port);
  port = next;
  if (typeof window === "number") windowId = window;
  next.onmessage = (ev: MessageEvent<FromHost>) => {
    if (port !== next) return;
    const id = ev.data?.id;
    if (typeof id !== "string") return;
    if (!receiveEvents(id, ev.data)) pending.get(id)?.settle(ev.data);
  };
  next.addEventListener("close", () => {
    if (port === next) drop(next);
  });
  const waiting = queue;
  queue = [];
  for (const message of waiting) {
    const out = leaveQueue(message);
    if (out) post(out);
  }
}

function listen(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  (window as unknown as { __windowLinkObserver: WindowLinkObserver }).__windowLinkObserver =
    windowLinkObserver;
  window.addEventListener("message", (ev: MessageEvent) => {
    if (ev.source !== window || ev.ports.length !== 1) return;
    const meta = (ev.data as { hostPort?: { link?: unknown; window?: unknown } } | null)?.hostPort;
    if (!meta || meta.link !== "window") return;
    setPort(ev.ports[0], meta.window);
  });
}

listen();

/** The request's headers as the host reads them, or a `TypeError` for a name or value `fetch`
 *  refuses and the host would drop. A string body that names no `Content-Type` is sent as `fetch`
 *  sends it. */
function readHeaders(
  init: RequestInit | undefined,
  hasStringBody: boolean,
): Record<string, string> {
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, name) => {
    headers[name] = value;
  });
  for (const [name, value] of Object.entries(headers)) {
    if (!TOKEN.test(name) || !FIELD_VALUE.test(value))
      throw new TypeError(`${name} is not a valid header`);
  }
  if (hasStringBody && !("content-type" in headers)) headers["content-type"] = TEXT_BODY_TYPE;
  return headers;
}

/** The request as the host reads it, or a `TypeError` for what `fetch` itself refuses or the host
 * would drop. */
function readRequest(
  input: string,
  init: RequestInit | undefined,
): { method: string; headers: Record<string, string>; body: string | undefined } {
  const method = (init?.method ?? "GET").toUpperCase();
  if (!METHODS.has(method)) throw new TypeError(`${method} is not a method the window host sends`);
  if (!input.startsWith("/")) throw new TypeError(`${input} is not a path on the daemon`);
  const given = init?.body;
  if (given !== undefined && given !== null && typeof given !== "string")
    throw new TypeError("a request body must be a string");
  const body = typeof given === "string" ? given : undefined;
  return { method, headers: readHeaders(init, body !== undefined), body };
}

/** The `Response` for the host's answer. */
function responseOf(m: FromHost): Response {
  const status = m.status;
  if (typeof status !== "number" || !(m.bytes instanceof ArrayBuffer) || !Array.isArray(m.headers))
    throw new TypeError(FAILED_TO_FETCH);
  const headers = new Headers();
  for (const pair of m.headers as Array<[string, string]>) headers.append(pair[0], pair[1]);
  const init = {
    status,
    statusText: typeof m.statusText === "string" ? m.statusText : "",
    headers,
  };
  return new Response(NULL_BODY_STATUS.has(status) ? null : m.bytes, init);
}

/** Rejects with the abort signal's reason, whatever it is: `fetch` rejects with `signal.reason` as
 *  given (a `DOMException`, or any value the caller passed to `abort()`), and a caller tells its
 *  own abort by it. */
function rejectWithReason(reject: (reason: unknown) => void, reason: unknown): void {
  reject(reason);
}

/** `fetch` of the daemon over the window's link to its host. */
export function windowFetch(input: string, init?: RequestInit): Promise<Response> {
  const signal = init?.signal ?? undefined;
  return new Promise<Response>((resolve, reject) => {
    if (signal?.aborted) {
      rejectWithReason(reject, signal.reason);
      return;
    }
    let request: ReturnType<typeof readRequest>;
    try {
      request = readRequest(input, init);
    } catch (err) {
      rejectWithReason(reject, err);
      return;
    }
    const id = `w${++nextId}`;
    const family = routeFamily(input);
    const deadlineMs = deadlineOf(family);
    const timedOut = (): DOMException =>
      new DOMException(
        `${request.method} ${family} timed out after ${String(deadlineMs)} ms`,
        "TimeoutError",
      );
    const onAbort = (): void => {
      const entry = pending.get(id);
      if (!entry) return;
      if (entry.timer) clearTimeout(entry.timer);
      pending.delete(id);
      const waiting = queue.findIndex((m) => m.op === "fetch" && m.id === id);
      if (waiting >= 0) {
        queue.splice(waiting, 1);
        windowLinkObserver.dequeued(id, "aborted");
      } // never sent: nothing to cancel
      else post({ op: "cancel", id });
      writeAborted(family);
      rejectWithReason(reject, signal?.reason);
    };
    const entry: Pending = {
      sent: false,
      deadlineMs,
      calledAt: Date.now(),
      timer: null,
      settle: (m) => {
        if (pending.get(id) !== entry) return;
        pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
        if (m !== null && m.ev === HostAnswer.Failed && m.failure === HostFailure.Timeout) {
          writeTimedOut(family, deadlineMs ?? 0);
          reject(timedOut());
          return;
        }
        if (m === null || m.ev !== "response") {
          reject(new TypeError(FAILED_TO_FETCH));
          return;
        }
        try {
          resolve(responseOf(m));
        } catch (err) {
          rejectWithReason(reject, err);
        }
      },
      expire: () => {
        if (pending.get(id) !== entry) return;
        pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
        const waiting = queue.findIndex((m) => m.op === "fetch" && m.id === id);
        if (waiting >= 0) queue.splice(waiting, 1);
        windowLinkObserver.dequeued(id, "timeout");
        writeTimedOut(family, deadlineMs ?? 0);
        reject(timedOut());
      },
    };
    pending.set(id, entry);
    signal?.addEventListener("abort", onAbort, { once: true });
    const message: ToHost = {
      op: "fetch",
      id,
      method: request.method,
      path: input,
      headers: request.headers,
      body: request.body,
      timeoutMs: deadlineMs ?? undefined,
      raw: true,
      family,
      survives: completesOnClose(request.method, input),
    };
    if (port) post(message);
    else {
      // The port has not arrived: the request waits, and its deadline runs from now, not from the
      // post.
      queue.push(message);
      windowLinkObserver.queued(id, "fetch", request.method, input);
      if (deadlineMs !== null) entry.timer = setTimeout(entry.expire, deadlineMs);
    }
  });
}

/** Opens `path` as an event stream over the window's link. Returns the stream's cancel: it ends the
 *  stream in the host and the handlers hear nothing more. A stream whose open is still queued (the
 *  port has not arrived) is dropped from the queue. */
export function openWindowEvents(
  path: string,
  lastEventId: string,
  handlers: WindowEventsHandlers,
): () => void {
  const id = `e${++nextId}`;
  const entry: {
    handlers: WindowEventsHandlers;
    sent: boolean;
    timer: ReturnType<typeof setTimeout> | null;
  } = { handlers, sent: false, timer: null };
  eventStreams.set(id, entry);
  if (port) post({ op: "events", id, path, lastEventId });
  else {
    queue.push({ op: "events", id, path, lastEventId });
    windowLinkObserver.queued(id, "events", "GET", path);
    const deadlineMs = deadlineOf(RequestTimedOutRouteFamily.STREAM);
    if (deadlineMs !== null) {
      entry.timer = setTimeout(() => {
        if (eventStreams.get(id) !== entry) return;
        eventStreams.delete(id);
        const waiting = queue.findIndex((m) => m.op === "events" && m.id === id);
        if (waiting >= 0) queue.splice(waiting, 1);
        windowLinkObserver.dequeued(id, "timeout");
        writeTimedOut(RequestTimedOutRouteFamily.STREAM, deadlineMs);
        handlers.onEnded(false, `no link to the window host within ${deadlineMs} ms`);
      }, deadlineMs);
    }
  }
  return () => {
    if (entry.timer) clearTimeout(entry.timer);
    if (!eventStreams.delete(id)) return; // it ended already, or was cancelled
    const waiting = queue.findIndex((m) => m.op === "events" && m.id === id);
    if (waiting >= 0) {
      queue.splice(waiting, 1);
      windowLinkObserver.dequeued(id, "aborted");
    } // never sent: nothing to cancel
    else post({ op: "cancel", id });
  };
}
