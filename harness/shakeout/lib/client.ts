// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The harness's one NodeSubstrateClient (vm_smoke.ts imports it; UI sprint 107 removed its copy):
// HTTP fetch + a tiny SSE reader over Node's http module. Lets each flow build a RunController and
// drive it without a browser in the loop.

import http from "node:http";
import type {
  FetchOpts,
  FetchResult,
  StreamHandlers,
  SubstrateClient,
  Unsubscribe,
} from "../../../web/transport/substrate_client";

export class NodeSubstrateClient implements SubstrateClient {
  constructor(private readonly baseUrl: string) {}

  async fetchJson<T>(pathPart: string, opts: FetchOpts = {}): Promise<FetchResult<T>> {
    const url = this.baseUrl + pathPart;
    const method = opts.method || "GET";
    const headers: Record<string, string> = { ...(opts.headers || {}) };
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    // UI sprint 097: the abort timer spans the BODY read too. It used to be cleared once the
    // headers arrived, so a response whose body never ends (an SSE stream fetched as JSON) hung
    // the caller until the flow's 15-minute watchdog. 5 s was also shorter than one real CLI
    // turn (POST /turn returns at park: 6.4 s measured for claude), so the default is 30 s.
    const ac = new AbortController();
    const timeoutMs = opts.timeoutMs ?? 30_000;
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    let response: Response;
    let text: string;
    try {
      response = await fetch(url, { method, headers, body, signal: ac.signal });
      text = await response.text();
    } catch (err) {
      const detail = ac.signal.aborted
        ? `timed out after ${timeoutMs} ms (${method} ${pathPart})`
        : err instanceof Error
          ? err.message
          : String(err);
      return {
        ok: false,
        status: 0,
        failureClass: ac.signal.aborted ? "timeout" : "network",
        detail,
      };
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      let failureClass = "http_error";
      let detail = text;
      try {
        const parsed = JSON.parse(text) as { failure_class?: string; detail?: string };
        if (parsed && typeof parsed.failure_class === "string") failureClass = parsed.failure_class;
        if (parsed && typeof parsed.detail === "string") detail = parsed.detail;
      } catch {
        /* keep raw */
      }
      return { ok: false, status: response.status, failureClass, detail };
    }
    if (!text) return { ok: true, data: null as unknown as T };
    try {
      return { ok: true, data: JSON.parse(text) as T };
    } catch (err) {
      return {
        ok: false,
        status: response.status,
        failureClass: "json_parse",
        detail: String(err),
      };
    }
  }

  streamRecord(sessionId: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe {
    return this._openSse(
      `/api/session/${encodeURIComponent(sessionId)}/events?since_seq=${sinceSeq}`,
      handlers,
    );
  }

  /** Streams a record given its filesystem path (delegate descent). */
  streamRecordByPath(recordRoot: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe {
    return this._openSse(
      `/api/records/by-path/events?path=${encodeURIComponent(recordRoot)}&since_seq=${sinceSeq}`,
      handlers,
    );
  }

  private _openSse(pathPart: string, handlers: StreamHandlers): Unsubscribe {
    const url = new URL(this.baseUrl + pathPart);
    // Track whether the stream reached its natural terminus (RunFinalised).
    // An EventSource distinguishes onError (transient
    // drop, controller will reconnect) from onClose (terminal, stop
    // reconnecting) via EventSource.readyState. Node's http.get has no such
    // state: a socket close fires `response.on("end")` whether the server
    // said its piece or died mid-stream. Mirror the browser semantic by
    // watching the envelope payload — anything ending BEFORE RunFinalised
    // is onError; after, onClose. Matches what handleStreamError vs
    // handleStreamClose in run_controller.ts expect.
    let sawRunFinalised = false;
    let unsubscribed = false;
    const request = http.get(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        headers: { Accept: "text/event-stream" },
      },
      (response) => {
        if (response.statusCode !== 200) {
          handlers.onError?.(new Error(`sse status ${response.statusCode}`));
          response.resume();
          return;
        }
        handlers.onOpen?.();
        let buffer = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          buffer += chunk;
          let idx;
          while ((idx = buffer.indexOf("\n\n")) >= 0) {
            const frame = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            const dataLine = frame.split("\n").find((line) => line.startsWith("data:"));
            if (!dataLine) continue;
            const payload = dataLine.slice(5).trimStart();
            try {
              const env = JSON.parse(payload);
              if (
                env &&
                typeof env === "object" &&
                (env as { kind?: string }).kind === "substrate.RunFinalised"
              ) {
                sawRunFinalised = true;
              }
              handlers.onEnvelope(env);
            } catch (err) {
              handlers.onError?.(err);
            }
          }
        });
        response.on("end", () => {
          if (unsubscribed) return;
          if (sawRunFinalised) handlers.onClose?.();
          else handlers.onError?.(new Error("sse socket closed before RunFinalised"));
        });
        response.on("error", (err) => {
          if (!unsubscribed) handlers.onError?.(err);
        });
      },
    );
    request.on("error", (err) => {
      if (!unsubscribed) handlers.onError?.(err);
    });
    return () => {
      unsubscribed = true;
      request.destroy();
    };
  }
}
