// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/window_host/requests.ts
// Sprint 680 (connection refactor, stage 3): the window host's connection to the daemon.
//
// Every request and record stream a pane makes leaves the window as a message on its port; the window host
// carries it to the daemon with Node `http` over `daemon.sock` (design paper r5, "How a host connects to the
// daemon"). This module is that carrying, with no window wiring: the port protocol is cards 681 and 4's. The
// measured shape is process/planning/2026-12-04-connection-architecture-refactor/prototype/window_host.cjs
// (RESULTS.md); what differs from it is the two things the prototype tried in its place:
//   - short requests share one keep-alive `http.Agent` and are admitted `maxSockets` at a time, where the
//     prototype spaced each connect 2 ms apart; a request beyond the count waits in this host's own queue, in
//     arrival order, under its own deadline. The queue is this module's and not the agent's because Node does
//     not end a queued request when it is aborted: it emits the abort's error only once the agent hands the
//     request a socket (measured on Node 25.9.0), so a deadline on a request queued behind held sockets would
//     pass unanswered;
//   - a connect the daemon refuses is retried with backoff inside the request's deadline and counted;
//   - a request that fails with ECONNRESET on a connection an earlier request had used, before any byte of its
//     answer, is sent once more (sprint 684): the daemon (HTTP/1.1, keep-alive) closed that idle connection
//     as the request was sent on it, Node's documented keep-alive race. The retry takes a fresh connection.
//
// A deadline is an AbortController aborted from a timer: Node's `timeout` option only adds an event and
// aborts nothing (Node 24.22.0 `http`, see WORKING_AGREEMENT.md). A request ends as one of four typed
// results; a deadline and a cancel are told apart by `error.cause`, which Node sets to the abort's reason.
//
// Nothing here emits a signal. REQUEST_TIMED_OUT and REQUEST_CANCELLED are written by the page (web/vm/electron_client.ts) from what
// the host tells it (electron/window_host/main.ts, sprint 692): this module only produces the typed results they report.

import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";

/** Sockets the short-request agent may hold open at once. Card 675 replaces this with twice the peak
 *  in-flight count it measures per window under the load gates. */
export const REQUEST_SOCKET_COUNT = 64;
/** The first retry of a refused connect waits this long; each further one doubles (design paper r5). */
export const CONNECT_BACKOFF_START_MS = 10;
/** The longest wait between two connects, so a daemon back after a restart is reached within this. */
export const CONNECT_BACKOFF_MAX_MS = 250;

/** How long a request keeps retrying a refused connect (sprint 692). Without a bound a request with no deadline (a turn's POST, a
 *  `/language` read) retried a dead daemon forever, where `fetch` failed at once. A refusal that clears is the daemon's listen queue
 *  filling under a burst (card 674: a burst of 200 connects lost 1 to 10) or the daemon starting; card 680 measured the longest wait
 *  for a connect at 153 ms under 100 requests at once. 5 s is thirty times that. After it the refusal is the answer (`failed`,
 *  code `ECONNREFUSED`), whatever the request's deadline is. */
export const CONNECT_RETRY_BOUND_MS = 5_000;

/** The abort reason of a request whose deadline passed. */
export class DeadlineExceeded extends Error {
  constructor(readonly deadlineMs: number) {
    super(`deadline of ${deadlineMs} ms exceeded`);
    this.name = "DeadlineExceeded";
  }
}

/** The abort reason of a request its caller cancelled (its pane or window closed). */
export class Cancelled extends Error {
  constructor(readonly why: string) {
    super(`cancelled: ${why}`);
    this.name = "Cancelled";
  }
}

/** The daemon's Unix socket: `SUBSTRATE_DAEMON_SOCK` when set, else `<SUBSTRATE_HOME>/daemon.sock`
 *  (`server.py`'s `uds_path`; the home defaults to `~/.substrate`, the kernel's `substrate_home()`). */
export function daemonSocketPath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.SUBSTRATE_DAEMON_SOCK) return env.SUBSTRATE_DAEMON_SOCK;
  return path.join(env.SUBSTRATE_HOME || path.join(os.homedir(), ".substrate"), "daemon.sock");
}

/** `GET` path of a session's record stream (`server.py` `_session_events`). */
export const sessionEventsPath = (sessionId: string, sinceSeq: number): string =>
  `/api/session/${encodeURIComponent(sessionId)}/events?since_seq=${sinceSeq}`;

/** `GET` path of a record stream by its directory (`server.py` `_record_events_by_path`). */
export const recordEventsPath = (recordRoot: string, sinceSeq: number): string =>
  `/api/records/by-path/events?path=${encodeURIComponent(recordRoot)}&since_seq=${sinceSeq}`;

// ── typed results ─────────────────────────────────────────────────────────────────────────────────

/** How a request or stream that did not complete ended. `refused` connects never end one: they retry. */
export type Ended =
  | { kind: "timeout"; deadlineMs: number }
  | { kind: "cancelled"; why: string }
  | { kind: "failed"; code: string; message: string };

export type RequestResult =
  | {
    kind: "response";
    status: number;
    /** The status line's reason phrase (`res.statusMessage`), which `Response.statusText` carries (sprint 690). */
    statusText: string;
    headers: http.IncomingHttpHeaders;
    body: Buffer;
    /** Refused connects this request retried. */
    retries: number;
    /** Time from the call to the agent giving the request a socket: the queue wait. */
    queuedMs: number;
    /** True when the request rode a connection an earlier request had used. */
    reusedSocket: boolean;
  }
  | (Ended & { retries: number });

export interface RequestSpec {
  path: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  /** Covers the wait for a socket, the connect and its retries, the headers and the body. */
  deadlineMs: number;
  /** The caller's cancel: aborting it ends the request as `cancelled`, its reason as `why`. */
  signal?: AbortSignal;
}

/** What a record stream ends with. `close` is the server's `end` event; `error` is the socket ending
 *  without one (the by-path route never sends it) or a frame that is not JSON. */
export type StreamEnd =
  | { kind: "close" }
  | { kind: "error"; reason: string }
  | (Ended & { status?: number });

export interface StreamHandlers {
  /** The response head arrived with status 200, as `EventSource`'s `open`. */
  onOpen(): void;
  /** One `data:` frame, parsed as JSON. */
  onEnvelope(envelope: unknown): void;
  /** Exactly once, last. */
  onEnd(end: StreamEnd): void;
  /** An event stream (`StreamSpec.events`): one event of any type, its data as sent. `onEnvelope` is not called. */
  onEvent?(event: SseEvent): void;
  /** An event stream: the server's `retry` field, as it is read. */
  onRetry?(ms: number): void;
  /** An event stream: the last event ID string changed (a blank line copied a new `id`, whether or not an event came with it). */
  onId?(lastEventId: string): void;
}

export interface StreamSpec {
  path: string;
  /** Covers the connect, its retries and the response head. Once the stream is open it has no deadline. */
  openDeadlineMs: number;
  signal?: AbortSignal;
  handlers: StreamHandlers;
  /** Sprint 691: read the stream as a page's `EventSource` reads it. Every event reaches `onEvent` with its type and
   *  data as sent (a frame is not parsed as JSON, and an `end` event is an event like any other); the response must be
   *  200 with a `text/event-stream` content type, and any other answer ends the stream as `failed` with its status
   *  (an `EventSource` fails for good on it); `lastEventId`, when it is not empty, is sent as `Last-Event-ID`. */
  events?: { lastEventId: string };
}

export interface StreamHandle {
  cancel(why?: string): void;
}

export interface DaemonRequestsOptions {
  socketPath?: string;
  /** Sockets of the short-request agent. Streams do not count against it. */
  maxSockets?: number;
  /** Called as each refused connect's retry begins. */
  onRetry?: (info: { path: string; retry: number; delayMs: number }) => void;
}

// ── server-sent events ────────────────────────────────────────────────────────────────────────────

export interface SseEvent {
  type: string;
  data: string;
  /** The stream's last event ID as it stood when this event was dispatched (the `id` field persists across events). */
  lastEventId: string;
}

/** The WHATWG server-sent-events line protocol, as `EventSource` reads it: lines end in LF, CR or CRLF
 *  (a CRLF split between two chunks stays one terminator), a blank line dispatches, a line opening with
 *  `:` is a comment, `data` lines join with LF, `event` names the type (default `message`). The record streams
 *  ignore `id` and `retry`: the host resumes them by its own `since_seq`. An event stream the page opens as an
 *  `EventSource` (sprint 691) reads both, as the standard says: `id` (not holding U+0000) sets the last event ID
 *  buffer, which a blank line copies to `lastEventId` whether or not an event is dispatched, and `retry` made of
 *  ASCII digits only is the reconnection time in milliseconds, told to `onRetry` as soon as the line is read. */
export class SseParser {
  private readonly decoder = new TextDecoder();
  private pending = "";
  private skipLf = false;
  private data: string[] = [];
  private type = "message";
  private idBuffer = "";
  /** The last event ID string: the buffer's value at the last blank line. */
  lastEventId: string;

  /** `lastEventId`: the event source's last event ID string when this connection opens. It is the buffer's first value, so the
   *  first event after a reconnect that sets no `id` carries it, as Chrome's `EventSource` and undici's do. */
  constructor(private readonly options: { onRetry?: (ms: number) => void; lastEventId?: string } = {}) {
    this.idBuffer = options.lastEventId ?? "";
    this.lastEventId = this.idBuffer;
  }

  push(chunk: Uint8Array): SseEvent[] {
    let text = this.decoder.decode(chunk, { stream: true });
    if (this.skipLf && text.startsWith("\n")) text = text.slice(1);
    if (text !== "") this.skipLf = false;
    const buffered = this.pending + text;
    const lines = buffered.split(/\r\n|\n|\r/);
    this.pending = lines.pop() ?? "";
    if (buffered.endsWith("\r")) this.skipLf = true;
    const out: SseEvent[] = [];
    for (const line of lines) {
      if (line === "") {
        this.lastEventId = this.idBuffer;
        if (this.data.length > 0) out.push({ type: this.type, data: this.data.join("\n"), lastEventId: this.lastEventId });
        this.data = [];
        this.type = "message";
      } else if (!line.startsWith(":")) {
        const at = line.indexOf(":");
        const field = at < 0 ? line : line.slice(0, at);
        const value = at < 0 ? "" : line.slice(at + 1).replace(/^ /, "");
        if (field === "data") this.data.push(value);
        else if (field === "event") this.type = value;
        else if (field === "id") { if (!value.includes("\u0000")) this.idBuffer = value; }
        else if (field === "retry") { if (/^[0-9]+$/.test(value)) this.options.onRetry?.(Number(value)); }
      }
    }
    return out;
  }
}

// ── one operation: a request or a stream open ─────────────────────────────────────────────────────

const reasonText = (reason: unknown): string =>
  typeof reason === "string" ? reason : reason instanceof Error ? reason.message : "cancelled";

/** The abort state of one request or stream: its controller, its deadline timer and its link to the
 *  caller's signal. */
class Operation {
  readonly ac = new AbortController();
  retries = 0;
  private timer: NodeJS.Timeout | null;
  private unlink: () => void = () => undefined;

  constructor(deadlineMs: number, caller?: AbortSignal) {
    this.timer = setTimeout(() => this.ac.abort(new DeadlineExceeded(deadlineMs)), deadlineMs);
    if (caller) {
      const onAbort = (): void => this.ac.abort(new Cancelled(reasonText(caller.reason)));
      if (caller.aborted) onAbort();
      else {
        caller.addEventListener("abort", onAbort, { once: true });
        this.unlink = () => caller.removeEventListener("abort", onAbort);
      }
    }
  }

  get signal(): AbortSignal { return this.ac.signal; }

  /** Runs `then` when the deadline passes or the caller cancels, at that moment (at once if already aborted).
   *  Node's own error for the abort can come later, or, for a request still queued, not until a socket frees. */
  onAbort(then: () => void): void {
    if (this.signal.aborted) then();
    else this.signal.addEventListener("abort", then, { once: true });
  }

  /** The deadline of a stream ends when it opens. */
  clearDeadline(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  release(): void {
    this.clearDeadline();
    this.unlink();
  }

  /** The typed end for an error: `error.cause` says whether the deadline or the caller aborted it (Node
   *  sets it to the abort's reason); the signal's own reason answers when the error carries none, as a
   *  response body cut off mid-read does. */
  typed(err: Error & { code?: string }): Ended {
    const own: unknown = err.cause;
    const cause = own instanceof DeadlineExceeded || own instanceof Cancelled
      ? own
      : this.signal.aborted ? this.signal.reason as unknown : undefined;
    if (cause instanceof DeadlineExceeded) return { kind: "timeout", deadlineMs: cause.deadlineMs };
    if (cause instanceof Cancelled) return { kind: "cancelled", why: cause.why };
    return { kind: "failed", code: err.code ?? err.name, message: err.message };
  }
}

// ── the host's connection ─────────────────────────────────────────────────────────────────────────

export class DaemonRequests {
  /** The daemon's Unix socket this host's requests and streams go to. */
  readonly socketPath: string;
  /** Short requests: keep-alive, `maxSockets` wide, one queue in arrival order. */
  private readonly requestAgent: http.Agent;
  /** Record streams: each holds a connection of its own while open, so none counts against the requests. */
  private readonly streamAgent = new http.Agent({ keepAlive: false });
  private readonly onRetry: DaemonRequestsOptions["onRetry"];
  private readonly maxInFlight: number;
  /** Short requests admitted and not yet ended. */
  private inFlight = 0;
  /** Short requests waiting for a slot, oldest first. */
  private readonly waiting: Array<() => void> = [];
  private retriesTotal = 0;
  private resetRetriesTotal = 0;

  constructor(options: DaemonRequestsOptions = {}) {
    this.socketPath = options.socketPath ?? daemonSocketPath();
    this.maxInFlight = options.maxSockets ?? REQUEST_SOCKET_COUNT;
    this.requestAgent = new http.Agent({ keepAlive: true, maxSockets: this.maxInFlight });
    this.onRetry = options.onRetry;
  }

  /** Refused connects retried since this object was made. */
  get retries(): number { return this.retriesTotal; }

  /** Requests sent a second time after ECONNRESET on a reused connection, since this object was made. */
  get resetRetries(): number { return this.resetRetriesTotal; }

  /** What the short requests hold now: admitted and in flight, idle connections the agent keeps, requests
   *  waiting for a slot. */
  agentState(): { busy: number; idle: number; queued: number } {
    const idle = Object.values(this.requestAgent.freeSockets).reduce((sum, list) => sum + (list?.length ?? 0), 0);
    return { busy: this.inFlight, idle, queued: this.waiting.length };
  }

  destroy(): void {
    this.requestAgent.destroy();
    this.streamAgent.destroy();
  }

  /** One short request. Resolves, never rejects, with the response or the typed end. */
  request(spec: RequestSpec): Promise<RequestResult> {
    return new Promise((resolve) => {
      const op = new Operation(spec.deadlineMs, spec.signal);
      const started = performance.now();
      let queuedMs = -1;
      let admitted = false;
      let settled = false;
      const start = (): void => {
        admitted = true;
        this.inFlight += 1;
        queuedMs = performance.now() - started;
        const headers = { ...spec.headers };
        // The daemon reads a request body by Content-Length and no other way; Node would chunk it.
        if (spec.body !== undefined) headers["Content-Length"] = String(Buffer.byteLength(spec.body));
        this.connect(op, this.requestAgent, { path: spec.path, method: spec.method ?? "GET", headers }, spec.body, {
          onResponse: (res, req) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk: Buffer) => chunks.push(chunk));
            res.on("end", () => finish({
              kind: "response", status: res.statusCode ?? 0, statusText: res.statusMessage ?? "", headers: res.headers, body: Buffer.concat(chunks),
              retries: op.retries, queuedMs, reusedSocket: req.reusedSocket,
            }));
            res.on("error", fail);
            res.on("close", () => { if (!res.complete) fail(new Error("response ended before its last byte")); });
          },
          onFail: fail,
        });
      };
      const finish = (result: RequestResult): void => {
        if (settled) return;
        settled = true;
        op.release();
        if (admitted) this.inFlight -= 1;
        else if (this.waiting.includes(start)) this.waiting.splice(this.waiting.indexOf(start), 1);
        resolve(result);
        this.admitWaiting();
      };
      const fail = (err: Error): void => finish({ ...op.typed(err), retries: op.retries });
      op.onAbort(() => fail(new Error("aborted")));
      if (settled) return;
      if (this.inFlight < this.maxInFlight) start();
      else this.waiting.push(start);
    });
  }

  private admitWaiting(): void {
    while (this.inFlight < this.maxInFlight && this.waiting.length > 0) this.waiting.shift()?.();
  }

  /** One record stream, delivered as `EventSource` delivers it to the page: `open` at the response head,
   *  each `data:` frame as an envelope, `close` on the server's `end` event, `error` when the socket ends
   *  without one. */
  openStream(spec: StreamSpec): StreamHandle {
    const op = new Operation(spec.openDeadlineMs, spec.signal);
    const { handlers } = spec;
    let ended = false;
    const end = (value: StreamEnd): void => {
      if (ended) return;
      ended = true;
      op.release();
      handlers.onEnd(value);
    };
    const fail = (err: Error): void => end(op.typed(err));
    op.onAbort(() => fail(new Error("aborted")));
    if (ended) return { cancel: () => undefined };
    const headers: Record<string, string> = { Accept: "text/event-stream", "Cache-Control": "no-cache" };
    if (spec.events?.lastEventId) headers["Last-Event-ID"] = spec.events.lastEventId;
    this.connect(op, this.streamAgent, {
      path: spec.path, method: "GET", headers,
    }, undefined, {
      onResponse: (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          end({ kind: "failed", code: `HTTP_${res.statusCode}`, message: `the stream answered HTTP ${res.statusCode}`, status: res.statusCode });
          return;
        }
        if (spec.events && !/^text\/event-stream\s*(;|$)/i.test(String(res.headers["content-type"] ?? ""))) {
          res.resume();
          end({ kind: "failed", code: "CONTENT_TYPE", message: `the stream answered ${String(res.headers["content-type"])}, not text/event-stream`, status: 200 });
          return;
        }
        op.clearDeadline();
        handlers.onOpen();
        const parser = new SseParser(spec.events ? { onRetry: (ms) => handlers.onRetry?.(ms), lastEventId: spec.events.lastEventId } : {});
        const stop = (value: StreamEnd): void => { end(value); res.destroy(); };
        let reportedId = spec.events?.lastEventId ?? "";
        res.on("data", (chunk: Buffer) => {
          for (const event of parser.push(chunk)) {
            if (ended) return;
            if (spec.events) { handlers.onEvent?.(event); continue; }
            if (event.type === "end") { stop({ kind: "close" }); return; }
            if (event.type !== "message") continue;
            let envelope: unknown;
            try { envelope = JSON.parse(event.data); } catch (err) { stop({ kind: "error", reason: `json: ${(err as Error).message}` }); return; }
            handlers.onEnvelope(envelope);
          }
          if (spec.events && !ended && parser.lastEventId !== reportedId) { reportedId = parser.lastEventId; handlers.onId?.(reportedId); }
        });
        const over = (): void => end({ kind: "error", reason: "socket ended without an end event" });
        res.on("end", over);
        res.on("close", over);
        res.on("error", fail);
      },
      onFail: fail,
    });
    return { cancel: (why = "cancelled") => op.ac.abort(new Cancelled(why)) };
  }

  /** Sends one request and retries it while the daemon refuses the connect (its listen queue is full, or it
   *  is restarting): after 10 ms, 20 ms, 40 ms and so on up to `CONNECT_BACKOFF_MAX_MS`, until the
   *  operation's signal aborts, which ends the wait. A request that fails with ECONNRESET on a reused
   *  connection before its response head is sent once more, once. Any other error, and every response, goes
   *  to the callbacks. */
  private connect(
    op: Operation,
    agent: http.Agent,
    options: http.RequestOptions,
    body: string | Uint8Array | undefined,
    on: { onResponse(res: http.IncomingMessage, req: http.ClientRequest): void; onFail(err: Error): void },
  ): void {
    let refusals = 0;
    let resetRetried = false;
    const connectingSince = performance.now();
    const attempt = (): void => {
      let answered = false;
      const req = http.request({ ...options, socketPath: this.socketPath, agent, signal: op.signal }, (res) => {
        answered = true;
        on.onResponse(res, req);
      });
      req.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "ECONNREFUSED" && !op.signal.aborted && performance.now() - connectingSince < CONNECT_RETRY_BOUND_MS) retryLater();
        else if (err.code === "ECONNRESET" && req.reusedSocket && !answered && !resetRetried && !op.signal.aborted) {
          resetRetried = true;
          this.resetRetriesTotal += 1;
          attempt();
        } else on.onFail(err);
      });
      req.end(body);
    };
    const retryLater = (): void => {
      const delayMs = Math.min(CONNECT_BACKOFF_START_MS * 2 ** refusals, CONNECT_BACKOFF_MAX_MS);
      refusals += 1;
      const onAbort = (): void => clearTimeout(timer);
      const timer = setTimeout(() => {
        op.signal.removeEventListener("abort", onAbort);
        op.retries += 1;
        this.retriesTotal += 1;
        this.onRetry?.({ path: options.path ?? "", retry: refusals, delayMs });
        attempt();
      }, delayMs);
      op.signal.addEventListener("abort", onAbort, { once: true });
    };
    attempt();
  }
}
