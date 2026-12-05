// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/vm/electron_client.ts — the SubstrateClient over a pane's port to its window host (sprint 681).
//
// In the Electron shell a pane's record stream does not run in the page. The page posts the request on the pane's
// MessagePort; the window host (electron/window_host/main.ts) carries it to the daemon over daemon.sock and posts
// back what EventSource gave `BrowserSubstrateClient`: open, each envelope, then close or error. The controller
// sees the same StreamHandlers calls it saw before.
//
// How the port arrives: the pane registry tells main a pane opened (`native.paneLink`, sprint 685); main makes a
// channel to the window's host and posts the other end to the page; the preload hands it over with
// `window.postMessage({ hostPort: { link: "pane", window, pane } }, "*", [port])` (electron/preload.ts, sprint 679).
// The port can arrive after the pane's first call, so a request made before it waits in a queue and is sent when
// the port arrives; a stream cancelled before then is dropped from the queue and never sent.
//
// `streamRecord` moved in sprint 681 and `streamRecordByPath` in sprint 687: both run in the window host. `fetchJson`
// moved in sprint 688: the page posts `{ op: "fetch", ... }` and reads the answer as `BrowserSubstrateClient.fetchJson`
// read its `Response`, so the `FetchResult` it returns is the one the browser client returned for the same answer
// (harness/fetch_json_parity.ts holds the two together). Differences, each the engine's and not the daemon's: the
// `detail` of a failed connect is Chromium's own text, "Failed to fetch", which the host's failure carries; a
// `timeoutMs` the browser client ignored is a deadline here, as `FetchOpts` documents it, and ends as
// `failureClass: "timeout"`; a request that names none has no deadline, as before.

import type { FetchOpts, FetchResult, StreamHandlers, SubstrateClient, Unsubscribe } from "./client";
import type { RecordEnvelope } from "./types";

/** What the page posts to a pane's host. */
type ToHost =
  | { op: "stream"; id: string; session: string; since: number }
  | { op: "stream_path"; id: string; root: string; since: number }
  | { op: "cancel"; id: string }
  | { op: "fetch"; id: string; method: string; path: string; headers: Record<string, string>; body: string | undefined; timeoutMs: number | undefined };

/** What the host posts for a stream: `ev` is the call `EventSource` would have made on the client. For a request, `ev`
 *  is `response` (`status`, `text`) or `failed` (`failure`, `detail`). */
interface FromHost { id?: unknown; ev?: unknown; envelopes?: unknown; status?: unknown; text?: unknown; failure?: unknown; detail?: unknown }

/** The host's answer tags for a request, and its two failure kinds (electron/window_host/main.ts posts them). */
const HostAnswer = { Response: "response", Failed: "failed" } as const;
const HostFailure = { Network: "network", Timeout: "timeout" } as const;

/** What `fetch` rejects with in Chromium when it cannot reach the server (`TypeError: Failed to fetch`): the detail of a
 *  request the host could not answer, because the host died or its port closed under it. */
const FAILED_TO_FETCH_DETAIL = "Failed to fetch";
const FAILED_TO_FETCH: FromHost = { ev: HostAnswer.Failed, failure: HostFailure.Network, detail: FAILED_TO_FETCH_DETAIL };

/** The `FetchResult` for the host's answer: `BrowserSubstrateClient.fetchJson`'s reading of a `Response`, applied to
 *  the status and body text the host posted (web/vm/client.ts). */
function readAnswer<T>(m: FromHost): FetchResult<T> {
  if (m.ev === HostAnswer.Failed || typeof m.status !== "number" || typeof m.text !== "string") return unanswered(m);
  if (m.status < 200 || m.status > 299) return refusal(m.status, m.text);
  return readBody<T>(m.status, m.text);
}

/** A request that got no answer: the connect failed, its deadline passed, or the host could not tell. */
function unanswered(m: FromHost): FetchResult<never> {
  const timedOut = m.ev === HostAnswer.Failed && m.failure === HostFailure.Timeout;
  return { ok: false, status: 0, failureClass: timedOut ? "timeout" : "network", detail: typeof m.detail === "string" ? m.detail : FAILED_TO_FETCH_DETAIL };
}

/** A status outside 200 to 299. The server's refusals are `{"error": "<message>"}` (server.py `_error`); a body that
 *  names `failure_class` or `detail` is read as the client always read it, and any other body is the detail as it is. */
function refusal(status: number, bodyText: string): FetchResult<never> {
  let failureClass = "http_error";
  let detail = bodyText;
  try {
    const fields = (JSON.parse(bodyText) ?? {}) as { failure_class?: unknown; detail?: unknown; error?: unknown };
    if (typeof fields.failure_class === "string") failureClass = fields.failure_class;
    if (typeof fields.detail === "string") detail = fields.detail;
    else if (typeof fields.error === "string") detail = fields.error;
  } catch { /* keep raw text */ }
  return { ok: false, status, failureClass, detail };
}

/** A status in 200 to 299: no body is `null`, JSON is its value, anything else is a `json_parse` failure. */
function readBody<T>(status: number, bodyText: string): FetchResult<T> {
  if (!bodyText) return { ok: true, data: null as unknown as T };
  try {
    return { ok: true, data: JSON.parse(bodyText) as T };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { ok: false, status, failureClass: "json_parse", detail };
  }
}

/** Panes whose clients exist, by pane id. A port is taken only for a pane in this table. */
const clients = new Map<number, ElectronSubstrateClient>();
let listening = false;

/** Installs the one `message` listener that takes each pane's port from the preload. Any script in the page can
 *  post the same shape to the window, so a port counts only when the event's `source` is this window (the
 *  preload's own `window.postMessage`), it carries exactly one port, it names a pane link, and a client for that
 *  pane exists. */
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

/** The pane is gone: closes its end of the port, which is the host's signal to cancel what the pane held. */
export function releasePaneClient(paneId: number): void {
  const client = clients.get(paneId);
  if (!client) return;
  clients.delete(paneId);
  client.close();
}

interface OpenStream { handlers: StreamHandlers }

export class ElectronSubstrateClient implements SubstrateClient {
  private port: MessagePort | null = null;
  /** Posts made before the port arrived, in order. */
  private queue: ToHost[] = [];
  private readonly streams = new Map<string, OpenStream>();
  /** The requests sent and not answered, by id: what answers each. An answer comes on this pane's port only, so it can
   *  reach no other pane's caller. */
  private readonly fetches = new Map<string, (m: FromHost) => void>();
  /** The pane is gone and its port stays open until its requests are answered (see `close`). */
  private closing = false;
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
    const answered = new Promise<FromHost>((resolve) => { this.fetches.set(id, resolve); });
    this.post({ op: "fetch", id, method: opts.method ?? "GET", path, headers, body, timeoutMs: opts.timeoutMs });
    return readAnswer<T>(await answered);
  }

  streamRecordByPath(recordRoot: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe {
    return this.openStream({ op: "stream_path", root: recordRoot, since: sinceSeq }, handlers);
  }

  streamRecord(sessionId: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe {
    return this.openStream({ op: "stream", session: sessionId, since: sinceSeq }, handlers);
  }

  /** Posts one stream request and returns its unsubscribe. */
  private openStream(request: { op: "stream"; session: string; since: number } | { op: "stream_path"; root: string; since: number }, handlers: StreamHandlers): Unsubscribe {
    const id = `s${++this.nextId}`;
    this.streams.set(id, { handlers });
    this.post({ ...request, id });
    return () => {
      if (!this.streams.delete(id)) return; // it ended already, or was cancelled
      const waiting = this.queue.findIndex((m) => m.op === "stream" && m.id === id);
      if (waiting >= 0) this.queue.splice(waiting, 1); // never sent: nothing to cancel
      else this.post({ op: "cancel", id });
    };
  }

  /** Called with the pane's port, once per link. A second port for the pane means the first link was replaced:
   *  what the first held is over. */
  setPort(port: MessagePort): void {
    if (this.port) this.drop(this.port, "the pane's link was replaced");
    this.port = port;
    port.onmessage = (ev: MessageEvent<FromHost>) => { if (this.port === port) this.receive(ev.data); };
    port.addEventListener("close", () => { if (this.port === port) this.drop(port, "the window host's port closed"); });
    const waiting = this.queue;
    this.queue = [];
    for (const message of waiting) port.postMessage(message);
  }

  /** The pane is gone (`releasePaneClient`). */
  close(): void {
    // The controller has unsubscribed its streams before the pane goes; none is told of the close.
    this.streams.clear();
    // A request the pane sent as it closed (⌘W posts `/end` and drops the pane in the same tick) is still answered, as a
    // page's `fetch` outlived its pane: the port stays open until the last answer lands, and then closes.
    if (this.fetches.size > 0 && this.port) { this.closing = true; return; }
    this.queue = [];
    this.fetches.clear(); // sent to no host (its port never came): nothing will answer, and nothing waits on the pane
    if (this.port) this.drop(this.port, "the pane closed");
  }

  private post(message: ToHost): void {
    if (this.port) this.port.postMessage(message);
    else this.queue.push(message);
  }

  /** A port that closed or was replaced: its streams end as a dropped connection ends an `EventSource`, which the
   *  controller answers with its reconnect. */
  private drop(port: MessagePort, why: string): void {
    this.port = null;
    port.onmessage = null;
    try { port.close(); } catch { /* already closed */ }
    const ended = [...this.streams.values()];
    this.streams.clear();
    this.queue = [];
    // A request the port took with it never answers: it fails as a request to a daemon that dropped it does.
    const unanswered = [...this.fetches.values()];
    this.fetches.clear();
    this.closing = false;
    for (const answer of unanswered) answer(FAILED_TO_FETCH);
    for (const stream of ended) stream.handlers.onError?.(new Error(why));
  }

  /** The envelopes of one socket read, in order. Each reaches `onEnvelope` as `EventSource`'s message events do: a
   *  handler that throws does not stop the next, and the stream's own unsubscribe, made inside a handler, ends the rest. */
  private deliver(id: string, stream: OpenStream, envelopes: unknown): void {
    if (!Array.isArray(envelopes)) return;
    for (const envelope of envelopes as RecordEnvelope[]) {
      if (this.streams.get(id) !== stream) return;
      try { stream.handlers.onEnvelope(envelope); } catch (err) { reportError(err); }
    }
  }

  private receive(m: FromHost): void {
    const id = m?.id;
    if (typeof id !== "string") return; // not a message about a stream or a request
    if (m.ev === HostAnswer.Response || m.ev === HostAnswer.Failed) this.answerFetch(id, m);
    else this.receiveStream(id, m);
  }

  private receiveStream(id: string, m: FromHost): void {
    const stream = this.streams.get(id);
    if (!stream) return; // cancelled, already ended, or not a stream message
    if (m.ev === "envelopes") { this.deliver(id, stream, m.envelopes); return; }
    if (m.ev === "close" || m.ev === "error") this.streams.delete(id);
    callHandler(stream.handlers, m);
  }

  /** The host's answer to one request. The last answer for a closed pane closes its port. */
  private answerFetch(id: string, m: FromHost): void {
    const answer = this.fetches.get(id);
    if (!answer) return; // already failed with its port, or not a request of this pane
    this.fetches.delete(id);
    answer(m);
    if (this.closing && this.fetches.size === 0 && this.port) this.drop(this.port, "the pane closed");
  }
}

/** The client call `EventSource` would have made for one host event. */
function callHandler(handlers: StreamHandlers, m: FromHost): void {
  switch (m.ev) {
    case "open": handlers.onOpen?.(); break;
    case "close": handlers.onClose?.(); break;
    case "error": handlers.onError?.(new Error("the record stream dropped")); break;
  }
}
