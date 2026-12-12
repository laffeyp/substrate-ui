// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/request_deadlines.ts — the test of card 692: every request has a deadline that starts at
// the call, a pane's close cancels what only reads, a request queued before the port arrives times
// out, and a dead daemon fails a request instead of holding it.
//
// A Node script, no Electron. The page's ends (`ElectronSubstrateClient`, `windowFetch`) run over
// real `MessageChannel`s against the window host's own handler (`attachPane`, `attachWindow`,
// electron/window_host/main.ts) and a real `DaemonRequests` (Node `http` on a Unix socket), and the
// daemon is a stub that holds the routes this test names. The signals the page writes are read from
// the page's own buffer.
//   1. the route table (web/transport/route_family.ts): every family the vocabulary names has a
//      deadline entry, the held turn POST and /language have none, paths classify as the daemon
//      routes them, and a request completes on close exactly when it can change state;
//   2. a deadline ends a held request as a typed timeout at its time and writes REQUEST_TIMED_OUT
//      (pane_id, route_family, deadline_ms); the host's socket to the daemon is cut;
//   3. a family with no deadline holds past any bound (the held /language), and a pane's close
//      cancels it: the host cuts the socket, the request answers `cancelled` and REQUEST_CANCELLED
//      (pane_closed, language) is written from the host's account;
//   4. a request that can change state is not cancelled by the close that follows it (⌘W: `/end`
//      and the drop in one tick): it is answered, nothing is written for it, and the port closes
//      after;
//   5. a request made before the pane's port arrives has its deadline from the call: it times out
//      unsent, REQUEST_TIMED_OUT is written, and the host never sees it; one whose port arrives in
//      time reaches the host with what is left of the deadline;
//   6. the window's link: the same, as a `TimeoutError` rejection, with the queue visible to
//      `windowLinkObserver`; its timeout and its caller's abort write REQUEST_TIMED_OUT and
//      REQUEST_CANCELLED (aborted) with `window_id` and no `pane_id` (sprint 696);
//   7. a daemon that is gone fails a request at once (ENOENT) and a daemon that refuses fails one
//      after CONNECT_RETRY_BOUND_MS, with a deadline and without one.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import * as http from "node:http";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { setTimeout as sleep } from "node:timers/promises";
import { ElectronSubstrateClient, releasePaneClient } from "../web/transport/pane_port_client";
import {
  completesOnClose,
  deadlineOf,
  routeFamily,
  ROUTE_DEADLINES_MS,
} from "../web/transport/route_family";
import { RequestTimedOutRouteFamily, Signal } from "../web/vocabulary/signals.gen";
import { CONNECT_RETRY_BOUND_MS, DaemonRequests } from "../electron/window_host/requests";
import {
  NO_DEADLINE_MS,
  attachPane,
  attachWindow,
  type DaemonLike,
  type HostPort,
} from "../electron/window_host/main";
import { scratchDir } from "./library/scratch_folders";
import { windowLinkObserverOf } from "./library/window_reading";

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

// ── the page's side, in Node
// ──────────────────────────────────────────────────────────────────────

type PortListener = (ev: { source: unknown; ports: unknown[]; data: unknown }) => void;
const portListeners: PortListener[] = [];
const fakeWindow: Record<string, unknown> = {
  addEventListener: (type: string, listener: PortListener) => {
    if (type === "message") portListeners.push(listener);
  },
};
(globalThis as unknown as { window: unknown }).window = fakeWindow;

/** What the preload does with a port main posts: every listener the page installed sees the window
 * message. */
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

// ── the daemon stub
// ───────────────────────────────────────────────────────────────────────────────

/** What the stub saw of each request: when it came, whether its connection was cut before it was
 * answered, and when. */
const seen: Array<{ method: string; path: string; at: number; cutAt: number | null }> = [];

function stubHandler(req: http.IncomingMessage, res: http.ServerResponse): void {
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
    // every other route is held: answered never
  });
}

/** The stub's requests for a path since `from`. */
const stubSaw = (path: string, from = 0) =>
  seen.filter((entry) => entry.path === path && entry.at >= from);

// ── the host, with the specs it was handed kept ──────────────────────────────────────────────────

function recording(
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

/** True when every condition holds; the checks use it for their compound claims so no function here
 * takes a branch for each. */
const all = (...conditions: boolean[]): boolean => conditions.every(Boolean);
const within = (value: number, low: number, high: number): boolean => value >= low && value < high;
const isTimeoutError = (err: unknown): boolean =>
  err instanceof DOMException && err.name === "TimeoutError";
const failedWith = (
  result: { ok: boolean; failureClass?: string },
  failureClass: string,
): boolean => !result.ok && result.failureClass === failureClass;

interface Context {
  daemon: ReturnType<typeof recording>;
  sock: string;
  dir: string;
}

// 1. the table
//    ─────────────────────────────────────────────────────────────────────────────────────

const Fam = RequestTimedOutRouteFamily;
const CLASSIFY: Array<[string, RequestTimedOutRouteFamily]> = [
  ["/api/session", Fam.SESSION],
  ["/api/session/s_1", Fam.SESSION],
  ["/api/session/s_1/end", Fam.SESSION],
  ["/api/session/s_1/interrupt", Fam.SESSION],
  ["/api/session/s_1/turn", Fam.TURN],
  ["/api/session/s_1/language", Fam.LANGUAGE],
  ["/api/session/s_1/events?since_seq=3", Fam.STREAM],
  ["/api/session/s_1/files/watch", Fam.STREAM],
  ["/api/session/s_1/files?dir=", Fam.FILES],
  ["/api/session/s_1/file?path=a", Fam.FILES],
  ["/api/session/s_1/files/list", Fam.FILES],
  ["/api/session/s_1/lines?path=a", Fam.FILES],
  ["/api/session/s_1/bytes?path=a", Fam.FILES],
  ["/api/session/s_1/search", Fam.FILES],
  ["/api/session/s_1/search/replace", Fam.FILES],
  ["/api/session/s_1/diff", Fam.DIFF],
  ["/api/session/s_1/tasks", Fam.TASKS],
  ["/api/session/s_1/tasks/t1/stop", Fam.TASKS],
  ["/api/session/s_1/runs", Fam.RUNS],
  ["/api/session/s_1/runs/r1/stop", Fam.RUNS],
  ["/api/session/s_1/children", Fam.CHILDREN],
  ["/api/session/s_1/mcp", Fam.MCP],
  ["/api/workspaces", Fam.WORKSPACE],
  ["/api/sessions/by-workspace?path=x", Fam.WORKSPACE],
  ["/api/models", Fam.MODELS],
  ["/api/bundles", Fam.BUNDLES],
  ["/api/assays", Fam.ASSAYS],
  ["/api/assay/x", Fam.ASSAYS],
  ["/api/records/r1/topology_graph", Fam.TOPOLOGY],
  ["/api/records/r1/runs", Fam.RECORDS],
  ["/api/records/by-path/events?path=x&since_seq=1", Fam.STREAM],
  ["/api/cli/codex/status", Fam.CLI],
  ["/api/cli/codex/pty/start", Fam.CLI],
  ["/api/cli/codex/pty/stream/p1", Fam.STREAM],
  ["/api/validate", Fam.TOPOLOGY],
  ["/api/no-such-route", Fam.OTHER],
  ["/api/x?y=1", Fam.OTHER],
  ["/", Fam.OTHER],
  ["/api/sessions", Fam.OTHER],
  ["/assets/index.js", Fam.OTHER],
];

const SURVIVAL: Array<[string, string, boolean]> = [
  ["POST", "/api/session/s_1/end", true],
  ["POST", "/api/session/s_1/turn", true],
  ["POST", "/api/session/s_1/interrupt", true],
  ["PATCH", "/api/session/s_1", true],
  ["PUT", "/api/session/s_1/file?path=a", true],
  ["POST", "/api/session/s_1/search/replace", true],
  ["POST", "/api/session", true],
  ["POST", "/api/session/s_1/tasks/t/stop", true],
  ["GET", "/api/session/s_1/language", false],
  ["GET", "/api/session/s_1/files?dir=", false],
  ["POST", "/api/session/s_1/search", false],
  ["POST", "/api/validate", false],
  ["GET", "/api/models", false],
];

function tableChecks(): void {
  const families = Object.values(Fam);
  const unbounded = new Set<RequestTimedOutRouteFamily>([Fam.TURN, Fam.LANGUAGE]);
  check(
    "table: every route family the vocabulary names has an entry",
    families.every((family) => family in ROUTE_DEADLINES_MS),
    `${families.length} families`,
  );
  check(
    "table: the held turn POST and /language have no deadline",
    all(ROUTE_DEADLINES_MS[Fam.TURN] === null, ROUTE_DEADLINES_MS[Fam.LANGUAGE] === null),
  );
  check(
    "table: every other family has a positive deadline",
    families
      .filter((family) => !unbounded.has(family))
      .every((family) => (ROUTE_DEADLINES_MS[family] ?? 0) > 0),
  );
  const wrong = CLASSIFY.filter(([path, family]) => routeFamily(path) !== family).map(
    ([path]) => `${path} -> ${routeFamily(path)}`,
  );
  check(
    "table: each path classifies as the daemon routes it",
    wrong.length === 0,
    `${CLASSIFY.length} paths; wrong: ${wrong.join("; ") || "none"}`,
  );
  const badSurvival = SURVIVAL.filter(
    ([method, path, completes]) => completesOnClose(method, path) !== completes,
  ).map(([method, path]) => `${method} ${path}`);
  check(
    "table: a request completes on close exactly when it can change state",
    badSurvival.length === 0,
    badSurvival.join("; "),
  );
  check(
    "table: a caller's own timeoutMs replaces the family's",
    all(
      deadlineOf(Fam.SESSION, 123) === 123,
      deadlineOf(Fam.TURN, 5) === 5,
      deadlineOf(Fam.TURN) === null,
    ),
  );
}

// 2. a deadline ends a held request ─────────────────────────────────────────────────────────────

async function deadlineChecks(context: Context): Promise<void> {
  ROUTE_DEADLINES_MS[Fam.MODELS] = 300;
  const a = openPane(context.daemon);
  const before = written(Signal.REQUEST_TIMED_OUT).length;
  const from = Date.now();
  const result = await a.client.fetchJson("/api/models");
  const took = Date.now() - from;
  const records = written(Signal.REQUEST_TIMED_OUT).slice(before);
  check(
    "deadline: a held request answers a typed timeout at its deadline",
    all(failedWith(result, "timeout"), within(took, 290, 700)),
    `${JSON.stringify(result)} after ${took} ms`,
  );
  const record = records[0];
  check(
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
  check(
    "deadline: the host cut its socket to the daemon",
    reached?.cutAt != null,
    JSON.stringify(reached),
  );
  releasePaneClient(a.pane);
  ROUTE_DEADLINES_MS[Fam.MODELS] = 30_000;
}

// 3 and 4. a pane's close ───────────────────────────────────────────────────────────────────────

async function closeChecks(context: Context): Promise<void> {
  const a = openPane(context.daemon);
  const lang = languagePath("s_close");
  const before = written(Signal.REQUEST_CANCELLED).length;
  const timedOutBefore = written(Signal.REQUEST_TIMED_OUT).length;
  const heldFrom = Date.now();
  const held = a.client.fetchJson(lang);
  // longer than any bound a family with a deadline would have given the held read in this test
  await sleep(1_200);
  const stillHeld = stubSaw(lang, heldFrom)[0];
  check(
    "close: a family with no deadline is still waiting after 1.2 s",
    all(
      stillHeld !== undefined,
      stillHeld?.cutAt === null,
      written(Signal.REQUEST_TIMED_OUT).length === timedOutBefore,
    ),
  );
  // ⌘W: the end is posted and the pane dropped in the same tick (App.tsx `closePaneNow`).
  const endOutcome = a.client
    .fetchJson("/api/session/s_close/end", { method: "POST", body: {} })
    .then((r) => ({ r, at: Date.now() }));
  const closedAt = Date.now();
  releasePaneClient(a.pane);
  const heldResult = await held;
  const heldAt = Date.now();
  check(
    "close: the held read answers `cancelled` at the close",
    all(failedWith(heldResult, "cancelled"), heldAt - closedAt < 500),
    `${JSON.stringify(heldResult)} after ${heldAt - closedAt} ms`,
  );
  await sleep(50);
  const read = stubSaw(lang, heldFrom)[0];
  check(
    "close: the host cut its socket to the daemon for the read",
    all(read?.cutAt != null, (read?.cutAt ?? Infinity) - closedAt < 500),
    JSON.stringify(read),
  );
  const records = written(Signal.REQUEST_CANCELLED).slice(before);
  const record = records[0];
  check(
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
  check(
    "close: the /end sent with the close is answered, not cancelled",
    all(answered.r.ok, answered.at - closedAt >= 300),
    `${JSON.stringify(answered.r)} after ${answered.at - closedAt} ms`,
  );
  await sleep(100);
  check(
    "close: nothing was written for the /end, and the port closed after its answer",
    all(written(Signal.REQUEST_CANCELLED).length === before + 1, a.host.closed),
  );
}

// 5. queued before the port arrives ─────────────────────────────────────────────────────────────

async function queuedChecks(context: Context): Promise<void> {
  ROUTE_DEADLINES_MS[Fam.MODELS] = 300;
  const a = openPane(context.daemon, false);
  const before = written(Signal.REQUEST_TIMED_OUT).length;
  const from = Date.now();
  const result = await a.client.fetchJson("/api/models");
  const took = Date.now() - from;
  check(
    "queued: a request made before the port arrives times out at its deadline from the call",
    all(failedWith(result, "timeout"), within(took, 290, 700)),
    `${JSON.stringify(result)} after ${took} ms`,
  );
  const records = written(Signal.REQUEST_TIMED_OUT).slice(before);
  const record = records[0];
  check(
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
  check("queued: the host never sees it", stubSaw("/api/models", from).length === 0);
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
  check(
    "queued: a request whose port arrives in time reaches the host with what is left",
    within(handed, 301, 411),
    `deadline handed to the daemon connection ${handed} ms`,
  );
  check(
    "queued: it times out 600 ms after the call, not 600 ms after the post",
    all(failedWith(late, "timeout"), within(tookLate, 570, 900)),
    `${JSON.stringify(late)} after ${tookLate} ms`,
  );
  releasePaneClient(b.pane);
  rec.destroy();
  ROUTE_DEADLINES_MS[Fam.MODELS] = 30_000;
}

/** One record, written for a window-level request: its payload is exactly `expected` (so `pane_id`
 * is absent), and the record's own pane is null. */
function windowTagCheck(
  label: string,
  records: Written[],
  expected: Record<string, unknown>,
): void {
  const record = records[0];
  const same = JSON.stringify(record?.payload) === JSON.stringify(expected);
  check(label, all(records.length === 1, same, record?.pane_id === null), JSON.stringify(records));
}

const isAbortError = (err: unknown): boolean =>
  err instanceof DOMException && err.name === "AbortError";

// 6. the window's link ─────────────────────────────────────────────────────────────────────────

async function windowChecks(context: Context): Promise<void> {
  const { windowFetch, windowLinkObserver } = await import("../web/transport/window_link");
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
  check(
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
  check(
    "window: a request queued before the port arrives rejects with a TimeoutError at its deadline from the call",
    all(isTimeoutError(outcome), within(took, 240, 700)),
    `${String(outcome)} after ${took} ms`,
  );
  check(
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
  check(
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
  check(
    "window: with the port, a request the daemon holds rejects with a TimeoutError from the host at its deadline",
    all(isTimeoutError(sent), within(sentTook, 240, 700)),
    `${String(sent)} after ${sentTook} ms`,
  );
  check(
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
  check(
    "window: a caller's abort rejects with the reason it gave",
    all(aborted instanceof DOMException, isAbortError(aborted)),
  );
  windowTagCheck(
    "window: the abort writes REQUEST_CANCELLED (aborted) with the window's id and no pane_id",
    cancelledRecords,
    { window_id: 1, route_family: "files", reason: "aborted" },
  );
  check(
    "window: a request that timed out or was aborted writes one tag, not two",
    written(Signal.REQUEST_TIMED_OUT).length === timedBefore + 2,
    `${written(Signal.REQUEST_TIMED_OUT).length - timedBefore} timeouts`,
  );
  ROUTE_DEADLINES_MS[Fam.FILES] = 120_000;
  windowLinkObserver.queued = original.queued;
  windowLinkObserver.dequeued = original.dequeued;
}

// 7. a dead daemon ─────────────────────────────────────────────────────────────────────────────

/** A Unix socket file with nothing listening: a daemon that was killed. */
async function staleSocket(path: string): Promise<void> {
  const child = spawn(
    process.execPath,
    ["-e", "require('net').createServer().listen(process.argv[1], () => console.log('up'))", path],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await new Promise<void>((resolve) => child.stdout.once("data", () => resolve()));
  child.kill("SIGKILL");
  await new Promise<void>((resolve) => child.once("exit", () => resolve()));
}

async function deadChecks(context: Context): Promise<void> {
  const gone = new DaemonRequests({ socketPath: join(context.dir, "none.sock") });
  const first = Date.now();
  const absent = await gone.request({ path: "/api/models", deadlineMs: NO_DEADLINE_MS });
  check(
    "dead: a socket that is gone fails a request with no deadline at once",
    all(
      absent.kind === "failed",
      (absent as { code?: string }).code === "ENOENT",
      Date.now() - first < 200,
    ),
    `${absent.kind} after ${Date.now() - first} ms`,
  );
  gone.destroy();

  const stale = join(context.dir, "stale.sock");
  await staleSocket(stale);
  const dead = new DaemonRequests({ socketPath: stale });
  const opened = Date.now();
  const noDeadline = await dead.request({
    path: "/api/session/s_dead/turn",
    method: "POST",
    body: "{}",
    deadlineMs: NO_DEADLINE_MS,
  });
  const tookNone = Date.now() - opened;
  check(
    "dead: a refusing daemon fails a request with no deadline after the retry bound, where it retried for ever",
    all(
      noDeadline.kind === "failed",
      (noDeadline as { code?: string }).code === "ECONNREFUSED",
      within(tookNone, CONNECT_RETRY_BOUND_MS - 100, CONNECT_RETRY_BOUND_MS + 1_500),
    ),
    `${noDeadline.kind} after ${tookNone} ms, ${noDeadline.retries} retries`,
  );
  const second = Date.now();
  const shortDeadline = await dead.request({ path: "/api/models", deadlineMs: 400 });
  check(
    "dead: a request with a deadline passed ends at the deadline",
    all(shortDeadline.kind === "timeout", Date.now() - second < 900),
    `${shortDeadline.kind} after ${Date.now() - second} ms`,
  );
  dead.destroy();
}

async function main(): Promise<void> {
  const dir = scratchDir("deadlines-");
  mkdirSync(dir, { recursive: true });
  const sock = join(dir, "d.sock");
  if (Buffer.byteLength(sock) > 100)
    throw new Error(`the socket path is too long for a Unix socket: ${sock}`);
  const server = http.createServer(stubHandler);
  await new Promise<void>((resolve) => server.listen(sock, resolve));
  const context: Context = { daemon: recording(sock), sock, dir };
  tableChecks();
  await deadlineChecks(context);
  await closeChecks(context);
  await queuedChecks(context);
  await windowChecks(context);
  await deadChecks(context);
  context.daemon.destroy();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

main().then(
  () => {
    console.log(
      failures === 0 ? "request_deadlines: ok" : `request_deadlines: ${failures} check(s) FAILED`,
    );
    process.exit(failures === 0 ? 0 : 1);
  },
  (err: unknown) => {
    console.error(`request_deadlines: the run failed — ${String(err)}`);
    process.exit(2);
  },
);
