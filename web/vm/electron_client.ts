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
// goes to the browser client until stage 4 moves it over the same port.

import { BrowserSubstrateClient, type FetchOpts, type FetchResult, type StreamHandlers, type SubstrateClient, type Unsubscribe } from "./client";
import type { RecordEnvelope } from "./types";

/** What the page posts to a pane's host. */
type ToHost =
  | { op: "stream"; id: string; session: string; since: number }
  | { op: "stream_path"; id: string; root: string; since: number }
  | { op: "cancel"; id: string };

/** What the host posts for a stream: `ev` is the call `EventSource` would have made on the client. */
interface FromHost { id?: unknown; ev?: unknown; envelopes?: unknown }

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
  private readonly browser = new BrowserSubstrateClient();
  private port: MessagePort | null = null;
  /** Posts made before the port arrived, in order. */
  private queue: ToHost[] = [];
  private readonly streams = new Map<string, OpenStream>();
  private nextId = 0;

  constructor(readonly paneId: number) {
    clients.set(paneId, this);
    listenForPorts();
  }

  fetchJson<T>(path: string, opts?: FetchOpts): Promise<FetchResult<T>> {
    return this.browser.fetchJson<T>(path, opts);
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
    this.queue = [];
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
    const stream = typeof id === "string" ? this.streams.get(id) : undefined;
    if (typeof id !== "string" || !stream) return; // cancelled, already ended, or not a stream message
    if (m.ev === "envelopes") { this.deliver(id, stream, m.envelopes); return; }
    if (m.ev === "close" || m.ev === "error") this.streams.delete(id);
    callHandler(stream.handlers, m);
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
