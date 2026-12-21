// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Socket and message-port rig for pane and window request deadline scenes.

import type * as http from "node:http";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { setTimeout as sleep } from "node:timers/promises";
import {
  ElectronSubstrateClient,
  releasePaneClient,
} from "../src/renderer/transport/pane_port_client";
import { ROUTE_DEADLINES_MS } from "../src/renderer/transport/route_family";
import { RequestTimedOutRouteFamily, Signal } from "../src/renderer/vocabulary/signals.gen";
import { DaemonRequests, type DaemonLike } from "../src/window_host/requests";
import type { HostPort } from "../src/window_host/host_port";
import { attachPane, attachWindow } from "../src/window_host/main";
import { windowLinkObserverOf } from "./library/window_reading";
import { CheckCount } from "./library/step_verdicts";

export const checks = new CheckCount();

type PortListener = (ev: { source: unknown; ports: unknown[]; data: unknown }) => void;
const portListeners: PortListener[] = [];
const fakeWindow: Record<string, unknown> = {
  addEventListener: (type: string, listener: PortListener) => {
    if (type === "message") portListeners.push(listener);
  },
};
(globalThis as unknown as { window: unknown }).window = fakeWindow;

function deliverPort(port: unknown, meta: Record<string, unknown>): void {
  for (const listener of portListeners)
    listener({ source: fakeWindow, ports: [port], data: { hostPort: meta } });
}

function hostEnd(port: NodePort): HostPort & { closed: boolean } {
  const end = {
    closed: false,
    on(event: "message" | "close", listener: ((ev: { data: unknown }) => void) & (() => void)) {
      if (event === "message") port.on("message", (data: unknown) => listener({ data }));
      else
        port.on("close", () => {
          end.closed = true;
          listener();
        });
      return end;
    },
    postMessage: (message: unknown) => port.postMessage(message),
    start: () => port.start(),
    close: () => port.close(),
  };
  return end;
}

interface Written {
  name: string;
  pane_id: number | null;
  payload: Record<string, unknown>;
}
const written = (tag: Signal): Written[] =>
  ((fakeWindow.__vmSignals as Written[] | undefined) ?? []).filter(
    (record) => record.name === String(tag),
  );

const seen: Array<{ method: string; path: string; at: number; cutAt: number | null }> = [];

export function stubHandler(req: http.IncomingMessage, res: http.ServerResponse): void {
  const record = {
    method: req.method ?? "",
    path: req.url ?? "",
    at: Date.now(),
    cutAt: null as number | null,
  };
  seen.push(record);
  res.on("close", () => {
    if (!res.writableFinished) record.cutAt = Date.now();
  });
  req.resume();
  req.on("end", () => {
    if (record.path.endsWith("/end"))
      setTimeout(() => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"ok":true}');
      }, 400);
  });
}

const stubSaw = (path: string, from = 0) =>
  seen.filter((entry) => entry.path === path && entry.at >= from);

export function recording(
  socketPath: string,
): DaemonLike & { specs: Array<{ path: string; deadlineMs: number }>; destroy(): void } {
  const real = new DaemonRequests({ socketPath });
  const specs: Array<{ path: string; deadlineMs: number }> = [];
  return {
    specs,
    request: (spec) => {
      specs.push({ path: spec.path, deadlineMs: spec.deadlineMs });
      return real.request(spec);
    },
    openStream: (spec) => real.openStream(spec),
    destroy: () => real.destroy(),
  };
}

let nextPane = 100;
function openPane(
  daemon: DaemonLike,
  deliver = true,
): {
  client: ElectronSubstrateClient;
  host: HostPort & { closed: boolean };
  pane: number;
  give(): void;
} {
  const pane = ++nextPane;
  const client = new ElectronSubstrateClient(pane);
  const channel = new MessageChannel();
  const host = hostEnd(channel.port1);
  attachPane(pane, host, daemon);
  const give = () => deliverPort(channel.port2, { link: "pane", window: 1, pane });
  if (deliver) give();
  return { client, host, pane, give };
}

const languagePath = (session: string) => `/api/session/${session}/language`;

export const all = (...conditions: boolean[]): boolean => conditions.every(Boolean);
export const within = (value: number, low: number, high: number): boolean =>
  value >= low && value < high;
const isTimeoutError = (err: unknown): boolean =>
  err instanceof DOMException && err.name === "TimeoutError";
const failedWith = (
  result: { ok: boolean; failureClass?: string },
  failureClass: string,
): boolean => !result.ok && result.failureClass === failureClass;

export interface Context {
  daemon: ReturnType<typeof recording>;
  sock: string;
  dir: string;
}

export const Fam = RequestTimedOutRouteFamily;

export async function deadlineChecks(context: Context): Promise<void> {
  ROUTE_DEADLINES_MS[Fam.MODELS] = 300;
  const a = openPane(context.daemon);
  const before = written(Signal.REQUEST_TIMED_OUT).length;
  const from = Date.now();
  const result = await a.client.fetchJson("/api/models");
  const took = Date.now() - from;
  const records = written(Signal.REQUEST_TIMED_OUT).slice(before);
  checks.check(
    "deadline: a held request answers a typed timeout at its deadline",
    all(failedWith(result, "timeout"), within(took, 290, 700)),
    `${JSON.stringify(result)} after ${took} ms`,
  );
  const record = records[0];
  checks.check(
    "deadline: REQUEST_TIMED_OUT is written with the pane, the family and the deadline",
    all(
      records.length === 1,
      record?.pane_id === a.pane,
      record?.payload.route_family === "models",
      record?.payload.deadline_ms === 300,
    ),
    JSON.stringify(records),
  );
  await sleep(100);
  const reached = stubSaw("/api/models", from)[0];
  checks.check(
    "deadline: the host cut its socket to the daemon",
    reached?.cutAt != null,
    JSON.stringify(reached),
  );
  releasePaneClient(a.pane);
  ROUTE_DEADLINES_MS[Fam.MODELS] = 30_000;
}

export async function closeChecks(context: Context): Promise<void> {
  const a = openPane(context.daemon);
  const lang = languagePath("s_close");
  const before = written(Signal.REQUEST_CANCELLED).length;
  const timedOutBefore = written(Signal.REQUEST_TIMED_OUT).length;
  const heldFrom = Date.now();
  const held = a.client.fetchJson(lang);
  await sleep(1_200);
  const stillHeld = stubSaw(lang, heldFrom)[0];
  checks.check(
    "close: a family with no deadline is still waiting after 1.2 s",
    all(
      stillHeld !== undefined,
      stillHeld?.cutAt === null,
      written(Signal.REQUEST_TIMED_OUT).length === timedOutBefore,
    ),
  );
  const endOutcome = a.client
    .fetchJson("/api/session/s_close/end", { method: "POST", body: {} })
    .then((r) => ({ r, at: Date.now() }));
  const closedAt = Date.now();
  releasePaneClient(a.pane);
  const heldResult = await held;
  const heldAt = Date.now();
  checks.check(
    "close: the held read answers `cancelled` at the close",
    all(failedWith(heldResult, "cancelled"), heldAt - closedAt < 500),
    `${JSON.stringify(heldResult)} after ${heldAt - closedAt} ms`,
  );
  await sleep(50);
  const read = stubSaw(lang, heldFrom)[0];
  checks.check(
    "close: the host cut its socket to the daemon for the read",
    all(read?.cutAt != null, (read?.cutAt ?? Infinity) - closedAt < 500),
    JSON.stringify(read),
  );
  const records = written(Signal.REQUEST_CANCELLED).slice(before);
  const record = records[0];
  checks.check(
    "close: REQUEST_CANCELLED (pane_closed, language) is written once, from the host's account",
    all(
      records.length === 1,
      record?.pane_id === a.pane,
      record?.payload.route_family === "language",
      record?.payload.reason === "pane_closed",
    ),
    JSON.stringify(records),
  );
  const answered = await endOutcome;
  checks.check(
    "close: the /end sent with the close is answered, not cancelled",
    all(answered.r.ok, answered.at - closedAt >= 300),
    `${JSON.stringify(answered.r)} after ${answered.at - closedAt} ms`,
  );
  await sleep(100);
  checks.check(
    "close: nothing was written for the /end, and the port closed after its answer",
    all(written(Signal.REQUEST_CANCELLED).length === before + 1, a.host.closed),
  );
}

export async function queuedChecks(context: Context): Promise<void> {
  ROUTE_DEADLINES_MS[Fam.MODELS] = 300;
  const a = openPane(context.daemon, false);
  const before = written(Signal.REQUEST_TIMED_OUT).length;
  const from = Date.now();
  const result = await a.client.fetchJson("/api/models");
  const took = Date.now() - from;
  checks.check(
    "queued: a request made before the port arrives times out at its deadline from the call",
    all(failedWith(result, "timeout"), within(took, 290, 700)),
    `${JSON.stringify(result)} after ${took} ms`,
  );
  const records = written(Signal.REQUEST_TIMED_OUT).slice(before);
  const record = records[0];
  checks.check(
    "queued: REQUEST_TIMED_OUT is written for it",
    all(
      records.length === 1,
      record?.pane_id === a.pane,
      record?.payload.route_family === "models",
      record?.payload.deadline_ms === 300,
    ),
    JSON.stringify(records),
  );
  a.give();
  await sleep(150);
  checks.check("queued: the host never sees it", stubSaw("/api/models", from).length === 0);
  releasePaneClient(a.pane);

  ROUTE_DEADLINES_MS[Fam.MODELS] = 600;
  const rec = recording(context.sock);
  const b = openPane(rec, false);
  const calledAt = Date.now();
  const pending = b.client.fetchJson("/api/models");
  await sleep(200);
  b.give();
  const late = await pending;
  const tookLate = Date.now() - calledAt;
  const handed = rec.specs[0]?.deadlineMs ?? -1;
  checks.check(
    "queued: a request whose port arrives in time reaches the host with what is left",
    within(handed, 301, 411),
    `deadline handed to the daemon connection ${handed} ms`,
  );
  checks.check(
    "queued: it times out 600 ms after the call, not 600 ms after the post",
    all(failedWith(late, "timeout"), within(tookLate, 570, 900)),
    `${JSON.stringify(late)} after ${tookLate} ms`,
  );
  releasePaneClient(b.pane);
  rec.destroy();
  ROUTE_DEADLINES_MS[Fam.MODELS] = 30_000;
}

function windowTagCheck(
  label: string,
  records: Written[],
  expected: Record<string, unknown>,
): void {
  const record = records[0];
  const same = JSON.stringify(record?.payload) === JSON.stringify(expected);
  checks.check(
    label,
    all(records.length === 1, same, record?.pane_id === null),
    JSON.stringify(records),
  );
}

const isAbortError = (err: unknown): boolean =>
  err instanceof DOMException && err.name === "AbortError";

export async function windowChecks(context: Context): Promise<void> {
  const { windowFetch, windowLinkObserver } = await import("../src/renderer/transport/window_link");
  const calls: string[] = [];
  const timedBefore = written(Signal.REQUEST_TIMED_OUT).length;
  const original = { queued: windowLinkObserver.queued, dequeued: windowLinkObserver.dequeued };
  windowLinkObserver.queued = (id, op, method, path) => {
    calls.push(`queued ${op} ${method} ${path}`);
    original.queued(id, op, method, path);
  };
  windowLinkObserver.dequeued = (id, how) => {
    calls.push(`dequeued ${how}`);
    original.dequeued(id, how);
  };
  checks.check(
    "window: the observer is on the window for a tracker to wrap",
    windowLinkObserverOf(fakeWindow) === windowLinkObserver,
  );
  ROUTE_DEADLINES_MS[Fam.FILES] = 250;
  const from = Date.now();
  const outcome = await windowFetch("/api/session/s_w/file?path=a").then(
    () => "resolved",
    (err: unknown) => err,
  );
  const took = Date.now() - from;
  checks.check(
    "window: a request queued before the port arrives rejects with a TimeoutError at its deadline from the call",
    all(isTimeoutError(outcome), within(took, 240, 700)),
    `${String(outcome)} after ${took} ms`,
  );
  checks.check(
    "window: the observer was told it entered the queue and left it by timeout",
    all(
      calls.length === 2,
      calls[0] === "queued fetch GET /api/session/s_w/file?path=a",
      calls[1] === "dequeued timeout",
    ),
    calls.join(" | "),
  );
  const queuedRecords = written(Signal.REQUEST_TIMED_OUT).slice(timedBefore);
  windowTagCheck(
    "window: the queued timeout writes REQUEST_TIMED_OUT with window_id null, no pane_id, the family and the deadline",
    queuedRecords,
    { window_id: null, route_family: "files", deadline_ms: 250 },
  );
  const channel = new MessageChannel();
  attachWindow(hostEnd(channel.port1), context.daemon);
  deliverPort(channel.port2, { link: "window", window: 1 });
  await sleep(100);
  checks.check(
    "window: the host never sees the request that timed out in the queue",
    stubSaw("/api/session/s_w/file?path=a", from).length === 0,
  );
  calls.length = 0;
  const second = Date.now();
  const sent = await windowFetch("/api/session/s_w/file?path=b").then(
    () => "resolved",
    (err: unknown) => err,
  );
  const sentTook = Date.now() - second;
  checks.check(
    "window: with the port, a request the daemon holds rejects with a TimeoutError from the host at its deadline",
    all(isTimeoutError(sent), within(sentTook, 240, 700)),
    `${String(sent)} after ${sentTook} ms`,
  );
  checks.check(
    "window: a request sent with the port is not in the queue",
    calls.length === 0,
    calls.join(" | "),
  );
  const sentRecords = written(Signal.REQUEST_TIMED_OUT).slice(timedBefore + 1);
  windowTagCheck(
    "window: the host's timeout writes REQUEST_TIMED_OUT with the window's id and no pane_id",
    sentRecords,
    { window_id: 1, route_family: "files", deadline_ms: 250 },
  );
  const cancelledBefore = written(Signal.REQUEST_CANCELLED).length;
  const abort = new AbortController();
  const aborting = windowFetch("/api/session/s_w/file?path=c", { signal: abort.signal }).then(
    () => "resolved",
    (err: unknown) => err,
  );
  await sleep(60);
  abort.abort(new DOMException("caller aborted", "AbortError"));
  const aborted = await aborting;
  const cancelledRecords = written(Signal.REQUEST_CANCELLED).slice(cancelledBefore);
  checks.check(
    "window: a caller's abort rejects with the reason it gave",
    all(aborted instanceof DOMException, isAbortError(aborted)),
  );
  windowTagCheck(
    "window: the abort writes REQUEST_CANCELLED (aborted) with the window's id and no pane_id",
    cancelledRecords,
    { window_id: 1, route_family: "files", reason: "aborted" },
  );
  checks.check(
    "window: a request that timed out or was aborted writes one tag, not two",
    written(Signal.REQUEST_TIMED_OUT).length === timedBefore + 2,
    `${written(Signal.REQUEST_TIMED_OUT).length - timedBefore} timeouts`,
  );
  ROUTE_DEADLINES_MS[Fam.FILES] = 120_000;
  windowLinkObserver.queued = original.queued;
  windowLinkObserver.dequeued = original.dequeued;
}
