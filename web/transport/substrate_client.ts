// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/transport/substrate_client.ts — SubstrateClient port and the browser adapter.
//
// The Presentation Model talks to substrate through this interface. A shell
// running in a browser plugs in `BrowserSubstrateClient` (fetch + EventSource).
// A different shell — Electron in-process, a test harness — plugs in its own
// adapter without touching the controller.

import type { RecordEnvelope } from "../controller/record_view/record_types";

export interface FetchOpts {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  /** Abort after this many ms, covering headers AND body (harness client; default 30 s). */
  timeoutMs?: number;
}

/** Result shape carried by every network call so failures are typed. */
export type FetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; failureClass: string; detail: string };

/** Callback pair a Controller registers with `streamRecord`. */
export interface StreamHandlers {
  onEnvelope: (env: RecordEnvelope) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onError?: (err: unknown) => void;
}

/** Function returned by `streamRecord` — call to unsubscribe. */
export type Unsubscribe = () => void;

export interface SubstrateClient {
  fetchJson<T>(path: string, opts?: FetchOpts): Promise<FetchResult<T>>;
  streamRecord(sessionId: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe;
  streamRecordByPath(recordRoot: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe;
}

/** The browser's own `fetch`, for web/transport/daemon_requests.ts outside the Electron shell (the browser harnesses and `vm_smoke`).
 *  Sprint 693: this module is the one place under web/ that names `fetch` and `EventSource` (ESLint
 *  `no-restricted-globals`; the window's CSP, `connect-src 'none'`, refuses both at run time in the Electron shell). */
export function browserFetch(input: string, init?: RequestInit): Promise<Response> {
  return fetch(input, init);
}

/** The browser's own `EventSource`, for web/transport/daemon_requests.ts outside the Electron
 *  shell. */
export function browserEvents(url: string): EventSource {
  return new EventSource(url);
}

export class BrowserSubstrateClient implements SubstrateClient {
  constructor(private readonly baseUrl: string = "") {}

  async fetchJson<T>(path: string, opts: FetchOpts = {}): Promise<FetchResult<T>> {
    const url = this.baseUrl + path;
    const init: RequestInit = { method: opts.method ?? "GET" };
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    if (Object.keys(headers).length) init.headers = headers;
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return { ok: false, status: 0, failureClass: "network", detail };
    }
    let bodyText = "";
    try { bodyText = await response.text(); } catch { /* empty */ }
    if (!response.ok) {
      let failureClass = "http_error";
      let detail = bodyText;
      // The server's refusals are `{"error": "<message>"}` (daemon/exchange.py `Exchange.error`); sprint 336 (plan row
      // F1, F331) reads that message. Before, the client looked only for `failure_class` and `detail`,
      // which the server never sends, so every refusal's detail was the raw JSON text.
      try {
        const parsed = JSON.parse(bodyText) as { failure_class?: string; detail?: string; error?: string };
        if (parsed && typeof parsed.failure_class === "string") failureClass = parsed.failure_class;
        if (parsed && typeof parsed.detail === "string") detail = parsed.detail;
        else if (parsed && typeof parsed.error === "string") detail = parsed.error;
      } catch { /* keep raw text */ }
      return { ok: false, status: response.status, failureClass, detail };
    }
    if (!bodyText) return { ok: true, data: null as unknown as T };
    try {
      return { ok: true, data: JSON.parse(bodyText) as T };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return { ok: false, status: response.status, failureClass: "json_parse", detail };
    }
  }

  streamRecord(sessionId: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe {
    const url = `${this.baseUrl}/api/session/${encodeURIComponent(sessionId)}/events?since_seq=${sinceSeq}`;
    return this._openSse(url, handlers);
  }

  /** Phase 8 item 4: stream a record given its filesystem path.
   * Backs `RunController.attachRecordRoot` for delegate descent. */
  streamRecordByPath(recordRoot: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe {
    const url = `${this.baseUrl}/api/records/by-path/events?path=${encodeURIComponent(recordRoot)}&since_seq=${sinceSeq}`;
    return this._openSse(url, handlers);
  }

  private _openSse(url: string, handlers: StreamHandlers): Unsubscribe {
    // Sprint 533: the server (`daemon/sessions/routes_events.py` session_events) stamps each frame `id: <seq>`. On this
    // EventSource's own built-in auto-retry (a transient drop the browser recovers without a new
    // instance), the browser replays the last id it saw as the `Last-Event-ID` request header, and
    // the server resumes past it — no client code sets the header, and the constructor cannot set an
    // initial one. The controller's explicit reconnect builds a fresh EventSource and resumes through
    // the `since_seq` query parameter instead (RunController.attachStream).
    const source = new EventSource(url);
    source.onopen = () => { handlers.onOpen?.(); };
    source.onmessage = (ev) => {
      try {
        const env = JSON.parse(ev.data) as RecordEnvelope;
        handlers.onEnvelope(env);
      } catch (err) {
        handlers.onError?.(err);
      }
    };
    // The server sends `end` before it closes a stream whose record has ended; without it the
    // EventSource would reconnect and ask again.
    source.addEventListener("end", () => { source.close(); handlers.onClose?.(); });
    source.onerror = (err) => {
      if (source.readyState === EventSource.CLOSED) handlers.onClose?.();
      else handlers.onError?.(err);
    };
    return () => { source.close(); };
  }
}
