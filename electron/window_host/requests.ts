// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/window_host/requests.ts
// Sprint 680 (connection refactor, stage 3): the window host's connection to the daemon.
//
// Every request and record stream a pane makes leaves the window as a message on its port; the
// window host carries it to the daemon with Node `http` over `daemon.sock` (design paper r5, "How a
// host connects to the daemon"). This module is that carrying, with no window wiring: the port
// protocol is cards 681 and 4's. The measured shape is
// process/planning/2026-12-04-connection-architecture-refactor/prototype/window_host.cjs
// (RESULTS.md); what differs from it is the two things the prototype tried in its place:
//   - short requests share one keep-alive `http.Agent` and are admitted `maxSockets` at a time,
//     where the prototype spaced each connect 2 ms apart; a request beyond the count waits in this
//     host's own queue, in arrival order, under its own deadline. The queue is this module's and
//     not the agent's because Node does not end a queued request when it is aborted: it emits the
//     abort's error only once the agent hands the request a socket (measured on Node 25.9.0), so a
//     deadline on a request queued behind held sockets would pass unanswered;
//   - a connect the daemon refuses is retried with backoff inside the request's deadline and
//     counted;
//   - a request that fails with ECONNRESET on a connection an earlier request had used, before any
//     byte of its answer, is sent once more (sprint 684): the daemon (HTTP/1.1, keep-alive) closed
//     that idle connection as the request was sent on it, Node's documented keep-alive race. The
//     retry takes a fresh connection.
//
// Three kinds of connection, each with its own agent, so what one holds never makes another wait
// (sprint 675, measured in WORKING_AGREEMENT.md): short requests share one keep-alive lane
// `REQUEST_SOCKET_COUNT` wide with a queue in arrival order; held requests (no deadline: a turn's
// POST until the turn parks, `/language`) have a lane with no cap, since each is a person's act and
// its answer takes minutes by design; record and event streams each hold a connection of their own
// for as long as they are open.
//
// A deadline is an AbortController aborted from a timer: Node's `timeout` option only adds an event
// and aborts nothing (Node 24.22.0 `http`, see WORKING_AGREEMENT.md). A request ends as one of four
// typed results; a deadline and a cancel are told apart by `error.cause`, which Node sets to the
// abort's reason.
//
// Nothing here emits a signal. REQUEST_TIMED_OUT and REQUEST_CANCELLED are written by the page
// (web/transport/pane_port_client.ts) from what the host tells it (electron/window_host/main.ts,
// sprint 692): this module only produces the typed results they report.

import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";

export const REQUEST_SOCKET_COUNT = 16;
export const HELD_FROM_DEADLINE_MS = 2 ** 31 - 1;
export const POOL_STATS_DIR_ENV = "SUBSTRATE_POOL_STATS_DIR";
export const POOL_STATS_WRITE_MS = 200;
export const CONNECT_BACKOFF_START_MS = 10;
export const CONNECT_BACKOFF_MAX_MS = 250;

export const CONNECT_RETRY_BOUND_MS = 5_000;

export class DeadlineExceeded extends Error {
  constructor(readonly deadlineMs: number) {
    super(`deadline of ${deadlineMs} ms exceeded`);
    this.name = "DeadlineExceeded";
  }
}

export class Cancelled extends Error {
  constructor(readonly why: string) {
    super(`cancelled: ${why}`);
    this.name = "Cancelled";
  }
}

export function daemonSocketPath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.SUBSTRATE_DAEMON_SOCK) return env.SUBSTRATE_DAEMON_SOCK;
  return path.join(env.SUBSTRATE_HOME || path.join(os.homedir(), ".substrate"), "daemon.sock");
}

export const sessionEventsPath = (sessionId: string, sinceSeq: number): string =>
  `/api/session/${encodeURIComponent(sessionId)}/events?since_seq=${sinceSeq}`;

export const recordEventsPath = (recordRoot: string, sinceSeq: number): string =>
  `/api/records/by-path/events?path=${encodeURIComponent(recordRoot)}&since_seq=${sinceSeq}`;

export type Ended =
  | { kind: "timeout"; deadlineMs: number }
  | { kind: "cancelled"; why: string }
  | { kind: "failed"; code: string; message: string };

export type RequestResult =
  | {
      kind: "response";
      status: number;
      statusText: string;
      headers: http.IncomingHttpHeaders;
      body: Buffer;
      retries: number;
      queuedMs: number;
      reusedSocket: boolean;
    }
  | (Ended & { retries: number });

export interface RequestSpec {
  path: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  deadlineMs: number;
  held?: boolean;
  signal?: AbortSignal;
}

export type StreamEnd =
  { kind: "close" } | { kind: "error"; reason: string } | (Ended & { status?: number });

export interface StreamHandlers {
  onOpen(): void;
  onEnvelope(envelope: unknown): void;
  onEnd(end: StreamEnd): void;
  onEvent?(event: SseEvent): void;
  onRetry?(ms: number): void;
  onId?(lastEventId: string): void;
}

export interface StreamSpec {
  path: string;
  openDeadlineMs: number;
  signal?: AbortSignal;
  handlers: StreamHandlers;
  events?: { lastEventId: string };
}

export interface StreamHandle {
  cancel(why?: string): void;
}

export interface DaemonRequestsOptions {
  socketPath?: string;
  maxSockets?: number;
  statsDir?: string;
  onRetry?: (info: { path: string; retry: number; delayMs: number }) => void;
}

export interface SseEvent {
  type: string;
  data: string;
  lastEventId: string;
}

export class SseParser {
  private readonly decoder = new TextDecoder();
  private pending = "";
  private skipLf = false;
  private data: string[] = [];
  private type = "message";
  private idBuffer = "";
  lastEventId: string;

  constructor(
    private readonly options: { onRetry?: (ms: number) => void; lastEventId?: string } = {},
  ) {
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
      if (line === "") this.dispatch(out);
      else if (!line.startsWith(":")) this.readField(line);
    }
    return out;
  }

  private dispatch(out: SseEvent[]): void {
    this.lastEventId = this.idBuffer;
    if (this.data.length > 0)
      out.push({ type: this.type, data: this.data.join("\n"), lastEventId: this.lastEventId });
    this.data = [];
    this.type = "message";
  }

  private readField(line: string): void {
    const at = line.indexOf(":");
    const field = at < 0 ? line : line.slice(0, at);
    const value = at < 0 ? "" : line.slice(at + 1).replace(/^ /, "");
    if (field === "data") this.data.push(value);
    else if (field === "event") this.type = value;
    else if (field === "id") {
      if (!value.includes("\u0000")) this.idBuffer = value;
    } else if (field === "retry") {
      if (/^[0-9]+$/.test(value)) this.options.onRetry?.(Number(value));
    }
  }
}

const reasonText = (reason: unknown): string =>
  typeof reason === "string" ? reason : reason instanceof Error ? reason.message : "cancelled";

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

  get signal(): AbortSignal {
    return this.ac.signal;
  }

  onAbort(then: () => void): void {
    if (this.signal.aborted) then();
    else this.signal.addEventListener("abort", then, { once: true });
  }

  clearDeadline(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  release(): void {
    this.clearDeadline();
    this.unlink();
  }

  typed(err: Error & { code?: string }): Ended {
    const own: unknown = err.cause;
    const cause =
      own instanceof DeadlineExceeded || own instanceof Cancelled
        ? own
        : this.signal.aborted
          ? (this.signal.reason as unknown)
          : undefined;
    if (cause instanceof DeadlineExceeded) return { kind: "timeout", deadlineMs: cause.deadlineMs };
    if (cause instanceof Cancelled) return { kind: "cancelled", why: cause.why };
    return { kind: "failed", code: err.code ?? err.name, message: err.message };
  }
}

export interface LaneStats {
  sockets: number | null;
  admitted: number;
  peakInFlight: number;
  peakQueued: number;
  peakSockets: number;
  queueWaitMs: { p50: number | null; p99: number | null; max: number };
}

export interface PoolStats {
  pid: number;
  startedAt: number;
  short: LaneStats;
  held: LaneStats;
  streams: { opened: number; open: number; peakOpen: number };
  refusedConnects: number;
  retries: number;
  resetRetries: number;
}

const percentile = (sorted: number[], at: number): number | null =>
  sorted.length === 0
    ? null
    : sorted[Math.min(sorted.length - 1, Math.ceil(at * sorted.length) - 1)];

const socketsHeld = (agent: http.Agent): number =>
  [agent.sockets, agent.freeSockets].reduce(
    (sum, byName) => sum + Object.values(byName).reduce((n, list) => n + (list?.length ?? 0), 0),
    0,
  );

class Lane {
  inFlight = 0;
  readonly waiting: Array<() => void> = [];
  readonly agent: http.Agent;
  private admitted = 0;
  private peakInFlight = 0;
  private peakQueued = 0;
  private peakSockets = 0;
  private maxWaitMs = 0;
  private readonly waits: number[] = [];

  constructor(
    readonly cap: number,
    private readonly sample: boolean,
  ) {
    this.agent = new http.Agent({ keepAlive: true, maxSockets: cap });
  }

  admit(waitMs: number): void {
    this.inFlight += 1;
    this.admitted += 1;
    this.peakInFlight = Math.max(this.peakInFlight, this.inFlight);
    this.maxWaitMs = Math.max(this.maxWaitMs, waitMs);
    if (this.sample) this.waits.push(waitMs);
  }

  noteQueued(): void {
    this.peakQueued = Math.max(this.peakQueued, this.waiting.length);
  }
  noteSockets(): void {
    this.peakSockets = Math.max(this.peakSockets, socketsHeld(this.agent));
  }

  stats(): LaneStats {
    const sorted = [...this.waits].sort((a, b) => a - b);
    return {
      sockets: Number.isFinite(this.cap) ? this.cap : null,
      admitted: this.admitted,
      peakInFlight: this.peakInFlight,
      peakQueued: this.peakQueued,
      peakSockets: this.peakSockets,
      queueWaitMs: {
        p50: percentile(sorted, 0.5),
        p99: percentile(sorted, 0.99),
        max: this.maxWaitMs,
      },
    };
  }
}

export class DaemonRequests {
  readonly socketPath: string;
  private readonly short: Lane;
  private readonly held: Lane;
  private readonly streamAgent = new http.Agent({ keepAlive: false });
  private readonly onRetry: DaemonRequestsOptions["onRetry"];
  private retriesTotal = 0;
  private resetRetriesTotal = 0;
  private refusedTotal = 0;
  private streamsOpened = 0;
  private streamsOpen = 0;
  private streamsPeak = 0;
  private readonly startedAt = Date.now();
  private readonly statsFile: string | null;
  private statsDirty = false;
  private statsTimer: NodeJS.Timeout | null = null;

  constructor(options: DaemonRequestsOptions = {}) {
    this.socketPath = options.socketPath ?? daemonSocketPath();
    const statsDir = options.statsDir ?? process.env[POOL_STATS_DIR_ENV] ?? "";
    this.short = new Lane(options.maxSockets ?? REQUEST_SOCKET_COUNT, statsDir !== "");
    this.held = new Lane(Infinity, statsDir !== "");
    this.onRetry = options.onRetry;
    this.statsFile = statsDir === "" ? null : path.join(statsDir, `host-${process.pid}.json`);
    if (this.statsFile) {
      mkdirSync(statsDir, { recursive: true });
      this.statsTimer = setInterval(() => this.writeStats(), POOL_STATS_WRITE_MS);
      this.statsTimer.unref();
    }
  }

  get retries(): number {
    return this.retriesTotal;
  }

  get resetRetries(): number {
    return this.resetRetriesTotal;
  }

  agentState(): { busy: number; idle: number; queued: number } {
    const idle = [this.short, this.held].reduce(
      (sum, lane) =>
        sum + Object.values(lane.agent.freeSockets).reduce((n, list) => n + (list?.length ?? 0), 0),
      0,
    );
    return {
      busy: this.short.inFlight + this.held.inFlight,
      idle,
      queued: this.short.waiting.length + this.held.waiting.length,
    };
  }

  poolStats(): PoolStats {
    return {
      pid: process.pid,
      startedAt: this.startedAt,
      short: this.short.stats(),
      held: this.held.stats(),
      streams: { opened: this.streamsOpened, open: this.streamsOpen, peakOpen: this.streamsPeak },
      refusedConnects: this.refusedTotal,
      retries: this.retriesTotal,
      resetRetries: this.resetRetriesTotal,
    };
  }

  private writeStats(): void {
    if (!this.statsFile || !this.statsDirty) return;
    this.statsDirty = false;
    try {
      const tmp = `${this.statsFile}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.poolStats()));
      renameSync(tmp, this.statsFile);
    } catch {}
  }

  destroy(): void {
    this.statsDirty = true;
    this.writeStats();
    if (this.statsTimer) clearInterval(this.statsTimer);
    this.short.agent.destroy();
    this.held.agent.destroy();
    this.streamAgent.destroy();
  }

  request(spec: RequestSpec): Promise<RequestResult> {
    return new Promise((resolve) => {
      const lane = (spec.held ?? spec.deadlineMs >= HELD_FROM_DEADLINE_MS) ? this.held : this.short;
      const op = new Operation(spec.deadlineMs, spec.signal);
      const started = performance.now();
      let queuedMs = -1;
      let admitted = false;
      let settled = false;
      const start = (): void => {
        admitted = true;
        queuedMs = performance.now() - started;
        lane.admit(queuedMs);
        this.statsDirty = true;
        const headers = { ...spec.headers };
        if (spec.body !== undefined)
          headers["Content-Length"] = String(Buffer.byteLength(spec.body));
        this.connect(
          op,
          lane.agent,
          { path: spec.path, method: spec.method ?? "GET", headers },
          spec.body,
          {
            onResponse: (res, req) => {
              const chunks: Buffer[] = [];
              res.on("data", (chunk: Buffer) => chunks.push(chunk));
              res.on("end", () =>
                finish({
                  kind: "response",
                  status: res.statusCode ?? 0,
                  statusText: res.statusMessage ?? "",
                  headers: res.headers,
                  body: Buffer.concat(chunks),
                  retries: op.retries,
                  queuedMs,
                  reusedSocket: req.reusedSocket,
                }),
              );
              res.on("error", fail);
              res.on("close", () => {
                if (!res.complete) fail(new Error("response ended before its last byte"));
              });
            },
            onFail: fail,
          },
        );
        lane.noteSockets();
      };
      const finish = (result: RequestResult): void => {
        if (settled) return;
        settled = true;
        op.release();
        if (admitted) lane.inFlight -= 1;
        else if (lane.waiting.includes(start)) lane.waiting.splice(lane.waiting.indexOf(start), 1);
        resolve(result);
        this.admitWaiting(lane);
      };
      const fail = (err: Error): void => finish({ ...op.typed(err), retries: op.retries });
      op.onAbort(() => fail(new Error("aborted")));
      if (settled) return;
      if (lane.inFlight < lane.cap) start();
      else {
        lane.waiting.push(start);
        lane.noteQueued();
        this.statsDirty = true;
      }
    });
  }

  private admitWaiting(lane: Lane): void {
    while (lane.inFlight < lane.cap && lane.waiting.length > 0) lane.waiting.shift()?.();
  }

  openStream(spec: StreamSpec): StreamHandle {
    const op = new Operation(spec.openDeadlineMs, spec.signal);
    const { handlers } = spec;
    let ended = false;
    this.streamsOpened += 1;
    this.streamsOpen += 1;
    this.streamsPeak = Math.max(this.streamsPeak, this.streamsOpen);
    this.statsDirty = true;
    const end = (value: StreamEnd): void => {
      if (ended) return;
      ended = true;
      this.streamsOpen -= 1;
      this.statsDirty = true;
      op.release();
      handlers.onEnd(value);
    };
    const fail = (err: Error): void => end(op.typed(err));
    op.onAbort(() => fail(new Error("aborted")));
    if (ended) return { cancel: () => undefined };
    const headers: Record<string, string> = {
      Accept: "text/event-stream",
      "Cache-Control": "no-cache",
    };
    if (spec.events?.lastEventId) headers["Last-Event-ID"] = spec.events.lastEventId;
    this.connect(
      op,
      this.streamAgent,
      {
        path: spec.path,
        method: "GET",
        headers,
      },
      undefined,
      {
        onResponse: (res) => {
          if (res.statusCode !== 200) {
            res.resume();
            end({
              kind: "failed",
              code: `HTTP_${res.statusCode}`,
              message: `the stream answered HTTP ${res.statusCode}`,
              status: res.statusCode,
            });
            return;
          }
          if (
            spec.events &&
            !/^text\/event-stream\s*(;|$)/i.test(String(res.headers["content-type"] ?? ""))
          ) {
            res.resume();
            end({
              kind: "failed",
              code: "CONTENT_TYPE",
              message: `the stream answered ${String(res.headers["content-type"])}, not text/event-stream`,
              status: 200,
            });
            return;
          }
          op.clearDeadline();
          handlers.onOpen();
          const parser = new SseParser(
            spec.events
              ? { onRetry: (ms) => handlers.onRetry?.(ms), lastEventId: spec.events.lastEventId }
              : {},
          );
          const stop = (value: StreamEnd): void => {
            end(value);
            res.destroy();
          };
          let reportedId = spec.events?.lastEventId ?? "";
          const deliver = (event: SseEvent): boolean => {
            if (ended) return false;
            if (spec.events) {
              handlers.onEvent?.(event);
              return true;
            }
            if (event.type === "end") {
              stop({ kind: "close" });
              return false;
            }
            if (event.type !== "message") return true;
            let envelope: unknown;
            try {
              envelope = JSON.parse(event.data);
            } catch (err) {
              stop({ kind: "error", reason: `json: ${(err as Error).message}` });
              return false;
            }
            handlers.onEnvelope(envelope);
            return true;
          };
          res.on("data", (chunk: Buffer) => {
            for (const event of parser.push(chunk)) if (!deliver(event)) return;
            if (spec.events && !ended && parser.lastEventId !== reportedId) {
              reportedId = parser.lastEventId;
              handlers.onId?.(reportedId);
            }
          });
          const over = (): void =>
            end({ kind: "error", reason: "socket ended without an end event" });
          res.on("end", over);
          res.on("close", over);
          res.on("error", fail);
        },
        onFail: fail,
      },
    );
    return { cancel: (why = "cancelled") => op.ac.abort(new Cancelled(why)) };
  }

  private connect(
    op: Operation,
    agent: http.Agent,
    options: http.RequestOptions,
    body: string | Uint8Array | undefined,
    on: {
      onResponse(res: http.IncomingMessage, req: http.ClientRequest): void;
      onFail(err: Error): void;
    },
  ): void {
    let refusals = 0;
    let resetRetried = false;
    const connectingSince = performance.now();
    const attempt = (): void => {
      let answered = false;
      const req = http.request(
        { ...options, socketPath: this.socketPath, agent, signal: op.signal },
        (res) => {
          answered = true;
          on.onResponse(res, req);
        },
      );
      req.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "ECONNREFUSED") {
          this.refusedTotal += 1;
          this.statsDirty = true;
        }
        if (
          err.code === "ECONNREFUSED" &&
          !op.signal.aborted &&
          performance.now() - connectingSince < CONNECT_RETRY_BOUND_MS
        )
          retryLater();
        else if (
          err.code === "ECONNRESET" &&
          req.reusedSocket &&
          !answered &&
          !resetRetried &&
          !op.signal.aborted
        ) {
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
