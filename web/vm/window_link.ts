// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/vm/window_link.ts — the page's end of its window's link to the window host (sprint 690).
//
// In the Electron shell the window's own requests (the editor's files, diffs and searches, the sign-in card, the bars:
// the requests that belong to no pane) do not run in the page. The page posts each on the window-level port, which main
// made at sprint 689 and the preload hands over as `{ hostPort: { link: "window", window } }`; the window host sends it
// to the daemon over daemon.sock and answers with the status, the reason phrase, the headers and the body's bytes. The
// page builds a `Response` from them, so a caller reads `ok`, `status`, `statusText`, `headers`, `text()`, `json()` and
// `arrayBuffer()` as it read `fetch`'s.
//
// The port can arrive after the page's first request: a request made before it waits in a queue and is sent when the
// port arrives, as `ElectronSubstrateClient` queues before a pane's port (web/vm/electron_client.ts). The listener is
// installed when this module loads, which is before the page's scripts finish, and main posts the port when the page has
// loaded. As for a pane's port, the page takes it only from an event whose `source` is this window, that carries exactly
// one port and names the window link.
//
// Sprint 691: the window's event streams (`daemonEvents`, web/vm/daemon.ts) run on the same port. `openWindowEvents` posts
// `{ op: "events" }`; the host answers with `open`, batches of `events`, `retry`, `id` and a last `ended` (electron/window_host/
// main.ts). It tells the caller each and holds no reconnect state: reconnecting is the caller's, as it is an `EventSource`'s own.
// A port that closes under an open stream ends it as a stream that was cut ends: not fatal.
//
// A request the caller aborts is cancelled in the host (`{ op: "cancel" }`) and rejects with the signal's reason, as
// `fetch`'s does. A request the host cannot answer, because its port closed or the daemon could not be reached, rejects
// with `TypeError("Failed to fetch")`, which is what Chromium's `fetch` rejects with when it cannot reach the server.

/** What the page posts to the window's host: the `fetch` op `electron/window_host/main.ts` reads, with `raw` set, the `events` op, and the cancel of either. */
type ToHost =
  | { op: "fetch"; id: string; method: string; path: string; headers: Record<string, string>; body: string | undefined; timeoutMs: undefined; raw: true }
  | { op: "events"; id: string; path: string; lastEventId: string }
  | { op: "cancel"; id: string };

/** What the host posts for a request or an event stream. */
interface FromHost {
  id?: unknown; ev?: unknown; status?: unknown; statusText?: unknown; headers?: unknown; bytes?: unknown;
  events?: unknown; ms?: unknown; lastEventId?: unknown; fatal?: unknown; reason?: unknown;
}

/** One event of an event stream, as the host read it. */
export interface WindowEvent { type: string; data: string; lastEventId: string }

/** What an event stream tells its caller, in the order the host posts. `onEnded` is last, once. */
export interface WindowEventsHandlers {
  onOpen(): void;
  onEvents(events: WindowEvent[]): void;
  onRetry(ms: number): void;
  /** The stream's last event ID moved with no event (a blank line after an `id` field). */
  onId(lastEventId: string): void;
  /** `fatal`: an answer an `EventSource` does not reconnect after. Not fatal: the stream was cut, or never opened. */
  onEnded(fatal: boolean, reason: string): void;
}

/** The methods the host sends (`FETCH_METHODS`, electron/window_host/main.ts): any other it drops without an answer. */
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
/** Statuses whose `Response` has no body: `new Response(bytes, { status: 204 })` throws. */
const NULL_BODY_STATUS = new Set([101, 204, 205, 304]);
/** Header names are RFC 9110 tokens and values carry no control character other than a tab (the host's own rule). */
const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const FIELD_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;
/** What `fetch` sends as the `Content-Type` of a string body that names none. */
const TEXT_BODY_TYPE = "text/plain;charset=UTF-8";

const FAILED_TO_FETCH = "Failed to fetch";

interface Pending {
  settle(m: FromHost | null): void;
  /** True once its message went out on a port; a queued one is dropped from the queue on abort and never sent. */
  sent: boolean;
}

let port: MessagePort | null = null;
/** Messages posted before the port arrived, in order. */
let queue: ToHost[] = [];
const pending = new Map<string, Pending>();
/** The event streams the page holds, by id: `sent` is true once the open went out on a port. */
const eventStreams = new Map<string, { handlers: WindowEventsHandlers; sent: boolean }>();
let nextId = 0;
let listening = false;

function post(message: ToHost): void {
  if (port) {
    port.postMessage(message);
    if (message.op === "fetch") { const entry = pending.get(message.id); if (entry) entry.sent = true; }
    if (message.op === "events") { const entry = eventStreams.get(message.id); if (entry) entry.sent = true; }
  } else queue.push(message);
}

/** A port that closed or was replaced: the requests it held never answer, and fail as a request the daemon dropped fails.
 *  Requests still queued stay for the next port. */
function drop(gone: MessagePort): void {
  gone.onmessage = null;
  try { gone.close(); } catch { /* already closed */ }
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
    return !!x && typeof x.type === "string" && typeof x.data === "string" && typeof x.lastEventId === "string";
  });
}

/** One event stream's message from the host, to its handlers. */
function receiveEvents(id: string, m: FromHost): boolean {
  const entry = eventStreams.get(id);
  if (!entry) return false;
  const { handlers } = entry;
  switch (m.ev) {
    case "open": handlers.onOpen(); break;
    case "events": handlers.onEvents(wellFormedEvents(m.events)); break;
    case "retry": if (typeof m.ms === "number") handlers.onRetry(m.ms); break;
    case "id": if (typeof m.lastEventId === "string") handlers.onId(m.lastEventId); break;
    case "ended":
      eventStreams.delete(id);
      handlers.onEnded(m.fatal === true, typeof m.reason === "string" ? m.reason : "");
      break;
  }
  return true;
}

function setPort(next: MessagePort): void {
  if (port) drop(port);
  port = next;
  next.onmessage = (ev: MessageEvent<FromHost>) => {
    if (port !== next) return;
    const id = ev.data?.id;
    if (typeof id !== "string") return;
    if (!receiveEvents(id, ev.data)) pending.get(id)?.settle(ev.data);
  };
  next.addEventListener("close", () => { if (port === next) drop(next); });
  const waiting = queue;
  queue = [];
  for (const message of waiting) post(message);
}

function listen(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("message", (ev: MessageEvent) => {
    if (ev.source !== window || ev.ports.length !== 1) return;
    const meta = (ev.data as { hostPort?: { link?: unknown } } | null)?.hostPort;
    if (!meta || meta.link !== "window") return;
    setPort(ev.ports[0]);
  });
}

listen();

/** Whether the page runs in the Electron shell, where its requests go through the window host. */
export function inElectronShell(): boolean {
  return typeof window !== "undefined" && (window as unknown as { native?: { isElectron?: boolean } }).native?.isElectron === true;
}

/** The request's headers as the host reads them, or a `TypeError` for a name or value `fetch` refuses and the host would drop. A
 *  string body that names no `Content-Type` is sent as `fetch` sends it. */
function readHeaders(init: RequestInit | undefined, hasStringBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, name) => { headers[name] = value; });
  for (const [name, value] of Object.entries(headers)) {
    if (!TOKEN.test(name) || !FIELD_VALUE.test(value)) throw new TypeError(`${name} is not a valid header`);
  }
  if (hasStringBody && !("content-type" in headers)) headers["content-type"] = TEXT_BODY_TYPE;
  return headers;
}

/** The request as the host reads it, or a `TypeError` for what `fetch` itself refuses or the host would drop. */
function readRequest(input: string, init: RequestInit | undefined): { method: string; headers: Record<string, string>; body: string | undefined } {
  const method = (init?.method ?? "GET").toUpperCase();
  if (!METHODS.has(method)) throw new TypeError(`${method} is not a method the window host sends`);
  if (!input.startsWith("/")) throw new TypeError(`${input} is not a path on the daemon`);
  const given = init?.body;
  if (given !== undefined && given !== null && typeof given !== "string") throw new TypeError("a request body must be a string");
  const body = typeof given === "string" ? given : undefined;
  return { method, headers: readHeaders(init, body !== undefined), body };
}

/** The `Response` for the host's answer. */
function responseOf(m: FromHost): Response {
  const status = m.status;
  if (typeof status !== "number" || !(m.bytes instanceof ArrayBuffer) || !Array.isArray(m.headers)) throw new TypeError(FAILED_TO_FETCH);
  const headers = new Headers();
  for (const pair of m.headers as Array<[string, string]>) headers.append(pair[0], pair[1]);
  const init = { status, statusText: typeof m.statusText === "string" ? m.statusText : "", headers };
  return new Response(NULL_BODY_STATUS.has(status) ? null : m.bytes, init);
}

/** Rejects with the abort signal's reason, whatever it is: `fetch` rejects with `signal.reason` as given (a `DOMException`, or
 *  any value the caller passed to `abort()`), and a caller tells its own abort by it. */
function rejectWithReason(reject: (reason: unknown) => void, reason: unknown): void {
  reject(reason);
}

/** `fetch` of the daemon over the window's link to its host. */
export function windowFetch(input: string, init?: RequestInit): Promise<Response> {
  const signal = init?.signal ?? undefined;
  return new Promise<Response>((resolve, reject) => {
    if (signal?.aborted) { rejectWithReason(reject, signal.reason); return; }
    let request: ReturnType<typeof readRequest>;
    try { request = readRequest(input, init); } catch (err) { rejectWithReason(reject, err); return; }
    const id = `w${++nextId}`;
    const onAbort = (): void => {
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      const waiting = queue.findIndex((m) => m.op === "fetch" && m.id === id);
      if (waiting >= 0) queue.splice(waiting, 1); // never sent: nothing to cancel
      else post({ op: "cancel", id });
      rejectWithReason(reject, signal?.reason);
    };
    const entry: Pending = {
      sent: false,
      settle: (m) => {
        if (pending.get(id) !== entry) return;
        pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
        if (m === null || m.ev !== "response") { reject(new TypeError(FAILED_TO_FETCH)); return; }
        try { resolve(responseOf(m)); } catch (err) { rejectWithReason(reject, err); }
      },
    };
    pending.set(id, entry);
    signal?.addEventListener("abort", onAbort, { once: true });
    post({ op: "fetch", id, method: request.method, path: input, headers: request.headers, body: request.body, timeoutMs: undefined, raw: true });
  });
}

/** Opens `path` as an event stream over the window's link. Returns the stream's cancel: it ends the stream in the host and the
 *  handlers hear nothing more. A stream whose open is still queued (the port has not arrived) is dropped from the queue. */
export function openWindowEvents(path: string, lastEventId: string, handlers: WindowEventsHandlers): () => void {
  const id = `e${++nextId}`;
  eventStreams.set(id, { handlers, sent: false });
  post({ op: "events", id, path, lastEventId });
  return () => {
    if (!eventStreams.delete(id)) return; // it ended already, or was cancelled
    const waiting = queue.findIndex((m) => m.op === "events" && m.id === id);
    if (waiting >= 0) queue.splice(waiting, 1); // never sent: nothing to cancel
    else post({ op: "cancel", id });
  };
}
