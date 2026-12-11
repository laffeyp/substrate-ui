// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/daemon_events_parity.ts — the test of `daemonEvents` over the window's link (sprint 691).
//
// A Node script, no Electron, in the method of harness/daemon_fetch_parity.ts. The references are real `EventSource`s: Node's
// (undici's; `node --experimental-eventsource`, which `npm run test:daemon-events-parity` runs) for every scenario, and
// Chrome's, driven by Playwright (`chromium.launch({ channel: "chrome" })`), for the two where undici departs from the standard
// (see "Where undici departs", below). Chromium is the engine the Electron window runs. The object under test is what `daemonEvents` returns in the Electron shell, a
// `WindowEventSource` (web/transport/daemon_requests.ts) over a real `MessageChannel` whose other end is the window host's own handler
// (`attachWindow`, electron/window_host/main.ts) over a real `DaemonRequests` (Node `http` on a Unix socket).
//
// One stub answers each route as a script, on a TCP port (the reference reads it) and on a Unix socket (the host reads it),
// and counts the connections each client makes. For each scenario both clients run the same script and the test compares
// what each saw: the events, in order, with their type, data and `lastEventId`; the `readyState` at every `error`; the
// connections the stub counted and the `Accept`, `Cache-Control` and `Last-Event-ID` headers of each; and whether the stub's
// connection was cut when the client closed. The scenarios:
//   1. named events, a comment, JSON data, and the watch's and the pty stream's own shapes;
//   2. multi-line data, an empty data line, a field with no colon, one space stripped, an event with no data, an unknown field;
//   3. line ends: CR, CRLF, a CRLF split between two writes; UTF-8 split between two writes, and a byte-order mark;
//   4. ids: `id` persists across events, an id with no event moves it, an `id` holding U+0000 is ignored, an empty `id` resets;
//   5. an error end: the socket closes; `error` at `readyState` 0, a reconnect after the server's `retry` (and the default, 3000
//      ms), `Last-Event-ID` on the next connection, an invalid `retry` ignored;
//   6. an answer that fails for good: 404, 500, 204, `text/plain`; and `text/event-stream; charset=utf-8`, which does not;
//   7. close: after the first event of a batch, while waiting to reconnect, on a live stream (the stub's connection is cut);
//   8. a burst of 5,000 events in one write and a 1 MiB event.
// Where undici departs from the standard, found by this test and settled against Chrome's `EventSource` (the engine the window
// runs): `close()` called in a handler does not stop the rest of the events of that read in undici (the standard queues each
// event as its own task, which does nothing once the source is closed); and an empty `id:` resets the event's `lastEventId`
// but undici still sends the earlier id as `Last-Event-ID` on the next connection (the standard sends none when the last event
// ID string is empty). Those two scenarios compare `WindowEventSource` to Chrome's.
// What only the host can do, and the reference does not: a stream opened while the daemon is down opens when it is back; a
// host whose port closes ends the streams it held and they reconnect on the next port; a stream opened before the port arrives
// waits; outside Electron `daemonEvents` is a real `EventSource`; a request the page makes with a bad path is refused.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import * as http from "node:http";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { chromium, type Browser } from "playwright";
import { setTimeout as sleep } from "node:timers/promises";
import { attachWindow, type DaemonLike, type HostPort } from "../electron/window_host/main";
import { DaemonRequests } from "../electron/window_host/requests";
import { scratchDir } from "./library/scratch_folders";

/** A Unix socket path is limited to sizeof(sun_path): 104 bytes on macOS (unix(4)). */
const SOCKET_PATH_LIMIT = 104;

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}
const show = (value: unknown): string => JSON.stringify(value)?.slice(0, 600) ?? String(value);
/** A message's data as the trace holds it: short data as it is, long data as its length and digest, so two 1 MiB values are compared whole. */
const dataOf = (data: string): string => (data.length <= 200 ? JSON.stringify(data) : `<${data.length} chars sha1 ${createHash("sha1").update(data).digest("hex")}>`);

// ── the window's side, in Node ────────────────────────────────────────────────────────────────────

type PortListener = (ev: { source: unknown; ports: unknown[]; data: unknown }) => void;
const portListeners: PortListener[] = [];
const fakeWindow = {
  native: { isElectron: true },
  addEventListener: (type: string, listener: PortListener) => { if (type === "message") portListeners.push(listener); },
};
(globalThis as unknown as { window: unknown }).window = fakeWindow;
/** The page's address: `WindowEventSource` resolves its URL against it. */
const PAGE = new URL("http://app.invalid/page");
(globalThis as unknown as { location: unknown }).location = PAGE;
/** What the preload does with the port main posts: the window message `window_link.ts` listens for. */
const deliver = (port: unknown): void => {
  for (const listener of portListeners) listener({ source: fakeWindow, ports: [port], data: { hostPort: { link: "window", window: 1 } } });
};

function hostEnd(port: NodePort): HostPort & { closed: boolean } {
  const end = {
    closed: false,
    on(event: "message" | "close", listener: ((ev: { data: unknown }) => void) & (() => void)) {
      if (event === "message") port.on("message", (data: unknown) => listener({ data }));
      else port.on("close", () => { end.closed = true; listener(); });
      return end;
    },
    postMessage: (message: unknown) => port.postMessage(message),
    start: () => port.start(),
    close: () => port.close(),
  };
  return end;
}

// ── the stub ──────────────────────────────────────────────────────────────────────────────────────

type Via = "tcp" | "unix";
interface Conn {
  /** This client's connection number to this route, from 0. */
  n: number;
  /** The `Last-Event-ID` the client sent, or "none". */
  lastId: string;
  res: http.ServerResponse;
  headers: http.IncomingHttpHeaders;
  write(chunk: string | Buffer): void;
  /** Ends the response (the socket closes). */
  end(): void;
  /** Resolves when the client's side of the connection is gone. */
  gone: Promise<void>;
}
interface Route {
  /** Status and content type; the default is 200 `text/event-stream`. */
  head?: { status: number; type?: string };
  run(conn: Conn): Promise<void> | void;
}

/** What the stub saw of each connection, by `via` and route. */
interface Seen { n: number; accept?: string; cache?: string; lastEventId?: string; cut: boolean; at: number }
const seen = new Map<string, Seen[]>();
const seenOf = (via: Via, route: string): Seen[] => seen.get(`${via} ${route}`) ?? [];

const ALL = "x".repeat(1 << 20);
const burst = Array.from({ length: 5000 }, (_, i) => `data: n${i}\n\n`).join("");

const END = "data: END\n\n";
const routes: Record<string, Route> = {
  "/named": { run: async (c) => {
    c.write('event: ready\ndata: {"files":3}\n\n'); await sleep(20);
    c.write("data: one\n\n"); await sleep(20);
    c.write(": ping\n\n"); await sleep(20);
    c.write('event: exit\ndata: {"exit_code":0}\n\n'); await sleep(20);
    c.write('data: {"changes":[{"path":"a.txt","change":"modified"}]}\n\n' + END);
  } },
  "/multiline": { run: (c) => {
    c.write("data: a\ndata: b\n\n" + "data:\n\n" + "data\n\n" + "data:  two spaces\n\n" + "data: x\ndata:\ndata: y\n\n"
      + "event: lonely\n\n" + "event: named\n\ndata: after\n\n" + "foo: bar\ndata: unknown field\n\n" + "data:no space\n\n"
      + "event: ghost\n: only a comment\n\n" + END);
  } },
  "/lineends": { run: async (c) => {
    c.write("data: cr\r\r"); await sleep(30);
    c.write("data: crlf\r\n\r\n"); await sleep(30);
    c.write("data: split\r"); await sleep(40);
    c.write("\ndata: tail\r\n\r"); await sleep(40);
    c.write("\n" + "data: mixed\ndata: lines\r\n\n" + END);
  } },
  "/utf8": { run: async (c) => {
    const bytes = Buffer.from("﻿data: é✓𝄞\n\ndata: ✓ second\n\n" + END);
    const cut = bytes.indexOf(0xe2) + 1; // inside the three bytes of ✓
    c.write(bytes.subarray(0, cut)); await sleep(40);
    c.write(bytes.subarray(cut, cut + 1)); await sleep(40);
    c.write(bytes.subarray(cut + 1));
  } },
  "/ids": { run: async (c) => {
    if (c.n === 0) {
      c.write("retry: 50\nid: 7\ndata: a\n\n"); await sleep(20);
      c.write("data: b\n\n"); await sleep(20);
      c.write("id: 9\n\n"); await sleep(20);
      c.write("id: x\u0000y\ndata: nul\n\n"); await sleep(20);
      c.end();
    } else if (c.n === 1) {
      c.write(`data: reconnect:${c.lastId}\n\n`); await sleep(20);
      c.write("id:\ndata: reset\n\n"); await sleep(20);
      c.write("data: after reset\n\n"); await sleep(20);
      c.end();
    } else c.write(`data: reconnect:${c.lastId}\n\n` + END);
  } },
  "/held-id": { run: async (c) => {
    if (c.n === 0) c.write("retry: 100\nid: 42\ndata: first\n\n");
    else c.write(`data: reconnect:${c.lastId}\n\n` + END);
    await c.gone;
  } },
  "/retry": { run: async (c) => {
    if (c.n === 0) { c.write("retry: 80\ndata: first\n\n"); await sleep(20); c.end(); }
    else c.write("data: second\n\n" + END);
  } },
  "/retry-invalid": { run: async (c) => {
    if (c.n === 0) { c.write("retry: 60\nretry: 5x\nretry: -3\ndata: first\n\n"); await sleep(20); c.end(); }
    else c.write("data: second\n\n" + END);
  } },
  "/retry-default": { run: async (c) => {
    if (c.n === 0) { c.write("data: first\n\n"); await sleep(20); c.end(); }
    else c.write("data: second\n\n" + END);
  } },
  "/status404": { head: { status: 404, type: "application/json" }, run: (c) => { c.write('{"error":"unknown session"}'); c.end(); } },
  "/status500": { head: { status: 500, type: "application/json" }, run: (c) => { c.write('{"error":"boom"}'); c.end(); } },
  "/status204": { head: { status: 204 }, run: (c) => c.end() },
  "/textplain": { head: { status: 200, type: "text/plain" }, run: (c) => { c.write("data: not events\n\n"); c.end(); } },
  "/charset": { head: { status: 200, type: "text/event-stream; charset=utf-8" }, run: (c) => { c.write("data: with charset\n\n" + END); } },
  "/batch": { run: (c) => { c.write("data: 1\n\ndata: 2\n\ndata: 3\n\n" + END); } },
  "/wait": { run: async (c) => {
    if (c.n === 0) { c.write("retry: 300\ndata: first\n\n"); await sleep(20); c.end(); }
    else c.write("data: second\n\n" + END);
  } },
  "/live": { run: async (c) => {
    for (let i = 0; i < 400 && !c.res.destroyed; i += 1) { c.write(`data: tick ${i}\n\n`); await sleep(15); }
  } },
  "/burst": { run: (c) => { c.write(burst + END); } },
  "/big": { run: (c) => { c.write(`data: ${ALL}\n\n` + END); } },
  "/watch-shape": { run: async (c) => {
    // daemon/workspace/routes_read.py `session_files_watch`: `event: ready`, change events, comment pings; the daemon ends it only by closing.
    c.write('event: ready\ndata: {"files":2,"truncated":false}\n\n'); await sleep(30);
    c.write('data: {"changes":[{"path":"a","change":"created"}]}\n\n'); await sleep(30);
    c.write(": ping\n\n" + END);
  } },
  "/pty-shape": { run: async (c) => {
    // daemon/drivers/routes.py `cli_pty_stream_endpoint`: base64 frames, then `event: exit` and the connection closes.
    c.write(`data: ${Buffer.from("Enter code: ").toString("base64")}\n\n`); await sleep(30);
    c.write(`data: ${Buffer.from("héllo ✓\r\n").toString("base64")}\n\n`); await sleep(30);
    c.write('event: exit\ndata: {"exit_code":0}\n\n'); c.end();
  } },
};

function stubHandler(via: Via): http.RequestListener {
  return (req, res) => {
    const url = new URL(req.url ?? "/", "http://stub.invalid");
    if (url.pathname === "/blank") { res.writeHead(200, { "Content-Type": "text/html" }); res.end("<!doctype html><title>blank</title>"); return; }
    const route = routes[url.pathname];
    if (!route) { res.writeHead(404); res.end(); return; }
    const key = `${via} ${url.pathname}`;
    const list = seen.get(key) ?? [];
    seen.set(key, list);
    const record: Seen = { n: list.length, accept: req.headers.accept, cache: req.headers["cache-control"], lastEventId: req.headers["last-event-id"] as string | undefined, cut: false, at: performance.now() };
    list.push(record);
    const head = route.head ?? { status: 200, type: "text/event-stream" };
    res.writeHead(head.status, head.type ? { "Content-Type": head.type, "Cache-Control": "no-cache", "Access-Control-Allow-Origin": "*" } : { "Access-Control-Allow-Origin": "*" });
    res.flushHeaders();
    let finished = false;
    res.on("finish", () => { finished = true; });
    const gone = new Promise<void>((resolve) => res.on("close", () => { if (!finished) record.cut = true; resolve(); }));
    const conn: Conn = {
      n: record.n, lastId: String(req.headers["last-event-id"] ?? "none"), res, headers: req.headers,
      write: (chunk) => { if (!res.destroyed) res.write(chunk); },
      end: () => { if (!res.destroyed) res.end(); },
      gone,
    };
    void Promise.resolve(route.run(conn)).catch(() => undefined);
  };
}

async function startStub(dir: string): Promise<{ tcp: string; socketPath: string; stop: () => Promise<void> }> {
  const onTcp = http.createServer(stubHandler("tcp"));
  const onUnix = http.createServer(stubHandler("unix"));
  const socketPath = join(dir, "stub.sock");
  if (socketPath.length >= SOCKET_PATH_LIMIT) throw new Error(`the stub's socket path is ${socketPath.length} bytes; a Unix socket allows ${SOCKET_PATH_LIMIT - 1}`);
  await new Promise<void>((resolve) => onTcp.listen(0, "127.0.0.1", resolve));
  await new Promise<void>((resolve) => onUnix.listen(socketPath, resolve));
  const address = onTcp.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const stop = async (): Promise<void> => {
    for (const server of [onTcp, onUnix]) { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
  };
  return { tcp: `http://127.0.0.1:${port}`, socketPath, stop };
}

// ── the observation ───────────────────────────────────────────────────────────────────────────────

/** What a client saw: its events in order as strings, and the time of each. */
interface Trace { lines: string[]; at: number[]; readyAtError: number[] }
type Source = EventSource;

const EVENT_NAMES = ["ready", "exit", "lonely", "named", "ghost"];

/** What a caller reads of a message event: its data (long data by digest), and its last event ID. */
const messageLine = (name: string, ev: { data: unknown; lastEventId: string }): string => `${name} data=${dataOf(String(ev.data))} id=${show(ev.lastEventId)}`;

/** Listens to every event the scenarios send, and records what a caller could read of each. */
function observe(es: Source, t0: number, hook?: (line: string, es: Source) => void): Trace {
  const trace: Trace = { lines: [], at: [], readyAtError: [] };
  const note = (line: string): void => { trace.lines.push(line); trace.at.push(performance.now() - t0); hook?.(line, es); };
  es.onopen = () => note(`open readyState=${es.readyState}`);
  es.onmessage = (ev) => note(messageLine("message", ev));
  es.onerror = () => { trace.readyAtError.push(es.readyState); note(`error readyState=${es.readyState}`); };
  for (const name of EVENT_NAMES) es.addEventListener(name, (ev) => note(`${messageLine(name, ev)} type=${ev.type}`));
  return trace;
}

interface Run { trace: Trace; seen: Seen[]; finalReady: number }

/** One client against one route: opens it, waits until `done` holds of the trace (or `limitMs`), optionally lets `after` act,
 *  waits `tailMs` for anything more, closes it, and reads what the stub counted. */
async function runOne(via: Via, route: string, make: () => Source, opts: { done: (t: Trace) => boolean; limitMs?: number; tailMs?: number; hook?: (line: string, es: Source) => void }): Promise<Run> {
  seen.delete(`${via} ${route}`);
  const t0 = performance.now();
  const es = make();
  const trace = observe(es, t0, opts.hook);
  const limit = performance.now() + (opts.limitMs ?? 6000);
  while (!opts.done(trace) && performance.now() < limit) await sleep(10);
  await sleep(opts.tailMs ?? 250);
  const finalReady = es.readyState;
  es.close();
  await sleep(80);
  return { trace, seen: seenOf(via, route).map((s) => ({ ...s })), finalReady };
}

const endSeen = (t: Trace): boolean => t.lines.some((line) => line.includes('data="END"'));
const errorSeen = (t: Trace): boolean => t.lines.some((line) => line.startsWith("error"));

interface Clients { real: (route: string) => Source; mine: (route: string) => Source; tcp: string; browser: Browser | null }

/** One scenario run in Chrome's `EventSource`, in a page; the trace has the lines `observe` writes. `closeOn`: the data of the
 *  message whose handler calls `close()`; `stopWhen`: the source of a function of the lines that says the run is over. */
async function runChrome(c: Clients, route: string, spec: { closeOn?: string; stopWhen: string; tailMs?: number }): Promise<Run> {
  seen.delete(`tcp ${route}`);
  const page = await c.browser!.newPage();
  try {
    await page.goto(`${c.tcp}/blank`); // the stub's own origin: no cross-origin rules between the page and its streams
    const out = await page.evaluate<{ lines: string[]; final: number }>(`(async function (url, names, closeOn, stopWhen, tailMs) {
      var lines = [], t0 = performance.now();
      var stop = eval("(" + stopWhen + ")");
      var es = new EventSource(url);
      var data = function (d) { return JSON.stringify(d); };
      es.onopen = function () { lines.push("open readyState=" + es.readyState); };
      es.onmessage = function (ev) { lines.push("message data=" + data(ev.data) + " id=" + JSON.stringify(ev.lastEventId)); if (closeOn !== null && ev.data === closeOn) es.close(); };
      es.onerror = function () { lines.push("error readyState=" + es.readyState); };
      names.forEach(function (n) { es.addEventListener(n, function (ev) { lines.push(n + " data=" + data(ev.data) + " id=" + JSON.stringify(ev.lastEventId) + " type=" + ev.type); }); });
      var limit = performance.now() + 6000;
      while (!stop(lines) && performance.now() < limit) await new Promise(function (r) { setTimeout(r, 10); });
      await new Promise(function (r) { setTimeout(r, tailMs); });
      var final = es.readyState;
      es.close();
      return { lines: lines, final: final };
    })(${JSON.stringify(c.tcp + route)}, ${JSON.stringify(EVENT_NAMES)}, ${JSON.stringify(spec.closeOn ?? null)}, ${JSON.stringify(spec.stopWhen)}, ${spec.tailMs ?? 250})`);
    await sleep(80);
    return { trace: { lines: out.lines, at: [], readyAtError: [] }, seen: seenOf("tcp", route).map((s) => ({ ...s })), finalReady: out.final };
  } finally { await page.close(); }
}

/** What differs between the reference's run and ours: events, the state before close, each connection's headers, which were cut. */
function differences(real: Run, mine: Run): string[] {
  const headers = (r: Run): string => show(r.seen.map((x) => [x.accept, x.cache, x.lastEventId ?? null]));
  const cuts = (r: Run): string => show(r.seen.map((x) => x.cut));
  const problems: string[] = [];
  if (JSON.stringify(real.trace.lines) !== JSON.stringify(mine.trace.lines)) problems.push(`events differ: reference ${show(real.trace.lines)}; ours ${show(mine.trace.lines)}`);
  if (real.finalReady !== mine.finalReady) problems.push(`readyState before close: reference ${real.finalReady}, ours ${mine.finalReady}`);
  if (headers(real) !== headers(mine)) problems.push(`connections differ: reference ${headers(real)}; ours ${headers(mine)}`);
  if (cuts(real) !== cuts(mine)) problems.push(`cut differ: reference ${cuts(real)}; ours ${cuts(mine)}`);
  return problems;
}

interface ChromeSpec { closeOn?: string; stopWhen: string; tailMs?: number }

/** The reference's run: undici's, or Chrome's where undici departs from the standard (the run of undici is then only compared, for the record). */
async function referenceRun(c: Clients, route: string, opts: Parameters<typeof runOne>[3], chrome?: ChromeSpec): Promise<Run | null> {
  const undici = await runOne("tcp", route, () => c.real(route), opts);
  if (!chrome) return undici;
  if (!c.browser) return null;
  const real = await runChrome(c, route, chrome);
  const ids = (r: Run): string => show(r.seen.map((x) => x.lastEventId ?? null));
  const departs = JSON.stringify(undici.trace.lines) !== JSON.stringify(real.trace.lines) || ids(undici) !== ids(real);
  console.log(`INFO  ${route}: undici ${departs ? "departs from Chrome here" : "agrees with Chrome"}`);
  return real;
}

/** Both clients on the same route: the traces must be equal line for line, and so must the connections the stub counted. */
async function same(c: Clients, label: string, route: string, opts: Parameters<typeof runOne>[3], chrome?: ChromeSpec): Promise<{ real: Run; mine: Run }> {
  const real = await referenceRun(c, route, opts, chrome);
  if (!real) { check(label, false, "Chrome is not available to Playwright (chromium.launch channel chrome)"); throw new Error("no Chrome"); }
  const mine = await runOne("unix", route, () => c.mine(route), opts);
  const problems = differences(real, mine);
  check(label, problems.length === 0, problems.length === 0 ? `${real.trace.lines.length} lines, ${real.seen.length} connection(s)` : problems.join(" | "));
  return { real, mine };
}

// ── scenarios ─────────────────────────────────────────────────────────────────────────────────────

/** Both runs satisfy `ok`. */
const bothRuns = (pair: { real: Run; mine: Run }, ok: (r: Run) => boolean): boolean => ok(pair.real) && ok(pair.mine);
const messages = (r: Run): number => r.trace.lines.filter((l) => l.startsWith("message")).length;
const sawLine = (r: Run, text: string): boolean => r.trace.lines.some((l) => l.includes(text));
/** The time from the first `error` to the `open` after it, or -1. */
const gap = (r: Run): number => {
  const first = r.trace.lines.findIndex((l) => l.startsWith("error"));
  const next = r.trace.lines.findIndex((l, i) => i > first && l.startsWith("open"));
  return first >= 0 && next > first ? r.trace.at[next] - r.trace.at[first] : -1;
};
const plain = { done: endSeen };

async function eventShapes(c: Clients): Promise<void> {
  await same(c, "named events: ready, a comment, a message, exit, a JSON change", "/named", plain);
  await same(c, "the watch's own shape (daemon/workspace/routes_read.py session_files_watch)", "/watch-shape", plain);
  const pty = await same(c, "the pty stream's own shape (daemon/drivers/routes.py cli_pty_stream_endpoint): frames, then exit, and the connection closes", "/pty-shape", { done: (t) => t.lines.some((l) => l.startsWith("exit")) && errorSeen(t), limitMs: 4000, tailMs: 100 });
  check("pty: both saw the exit event before the close", bothRuns(pty, (r) => r.trace.lines.some((l) => l.startsWith("exit"))));
  await same(c, "multi-line data, an empty data line, a field with no colon, one space stripped, an event with no data, an unknown field", "/multiline", plain);
  await same(c, "line ends: CR, CRLF, a CRLF split between two writes, mixed", "/lineends", plain);
  await same(c, "UTF-8 split inside a character between writes, and a byte-order mark", "/utf8", plain);
  await same(c, "a content type with a charset is an event stream", "/charset", plain);
}

async function idsAndRetries(c: Clients): Promise<void> {
  const ids = await same(c, "ids: persist across events, move with no event, a NUL is ignored, an empty id resets; the reconnect sends Last-Event-ID", "/ids",
    { done: (t) => sawLine({ trace: t } as Run, "after reset") && errorSeen(t) && t.lines.filter((l) => l.startsWith("open")).length >= 3, limitMs: 4000, tailMs: 100 },
    { stopWhen: `function (l) { return l.some(function (x) { return x.indexOf("after reset") >= 0; }) && l.filter(function (x) { return x.indexOf("open") === 0; }).length >= 3; }`, tailMs: 100 });
  check("ids: the second connection sent Last-Event-ID 9 (moved by a blank line with no event) and the third none (an empty id reset it), in Chrome and ours",
    bothRuns(ids, (r) => r.seen[1]?.lastEventId === "9" && r.seen[2]?.lastEventId === undefined), show(ids.mine.seen.map((x) => x.lastEventId)));
  const retry = await same(c, "an error end: `error` at readyState 0, a reconnect after the server's retry (80 ms), a second open", "/retry", plain);
  check("retry 80 ms: both reconnect no sooner than the retry and within 350 ms of it", bothRuns(retry, (r) => gap(r) >= 70 && gap(r) < 430), `reference ${gap(retry.real).toFixed(0)} ms, ours ${gap(retry.mine).toFixed(0)} ms`);
  check("retry: readyState was 0 (CONNECTING) at the error, in both", bothRuns(retry, (r) => r.trace.readyAtError[0] === 0), show([retry.real.trace.readyAtError, retry.mine.trace.readyAtError]));
  const invalid = await same(c, "retry: an invalid or negative retry is ignored; the valid one stands (60 ms)", "/retry-invalid", plain);
  check("retry-invalid: both reconnect near 60 ms", bothRuns(invalid, (r) => gap(r) >= 50 && gap(r) < 420), `reference ${gap(invalid.real).toFixed(0)} ms, ours ${gap(invalid.mine).toFixed(0)} ms`);
  const dflt = await same(c, "no retry: the default wait before the reconnect", "/retry-default", { done: endSeen, limitMs: 9000 });
  check("retry default: both wait about 3000 ms", bothRuns(dflt, (r) => gap(r) >= 2900 && gap(r) < 3500), `reference ${gap(dflt.real).toFixed(0)} ms, ours ${gap(dflt.mine).toFixed(0)} ms`);
}

async function failsForGood(c: Clients): Promise<void> {
  for (const [route, why] of [["/status404", "a 404"], ["/status500", "a 500"], ["/status204", "a 204"], ["/textplain", "a 200 with text/plain"]] as const) {
    const r = await same(c, `fails for good: ${why} fires error at readyState 2 and does not reconnect`, route, { done: errorSeen, limitMs: 3000, tailMs: 500 });
    check(`${route}: one connection only, readyState 2 (CLOSED) at the error, in both`, bothRuns(r, (x) => x.seen.length === 1 && x.trace.readyAtError[0] === 2), show([r.real.trace.readyAtError, r.mine.trace.readyAtError]));
  }
}

async function closing(c: Clients): Promise<void> {
  const inBatch = (line: string, es: Source): void => { if (line.includes('data="1"')) es.close(); };
  const batch = await same(c, "close() inside onmessage: the rest of that read's events are not dispatched", "/batch", { done: (t) => t.lines.some((l) => l.includes('data="1"')), tailMs: 300, hook: inBatch },
    { closeOn: "1", stopWhen: `function (l) { return l.some(function (x) { return x.indexOf('data="1"') >= 0; }); }`, tailMs: 300 });
  check("close in a handler: only the first event was seen, in Chrome and ours", bothRuns(batch, (r) => messages(r) === 1), show([batch.real.trace.lines, batch.mine.trace.lines]));
  const atError = (line: string, es: Source): void => { if (line.startsWith("error")) es.close(); };
  const wait = await same(c, "close() in the error handler: no reconnect", "/wait", { done: errorSeen, tailMs: 700, hook: atError });
  check("close at the error: one connection only, readyState 2, in both", bothRuns(wait, (r) => r.seen.length === 1 && r.finalReady === 2), show([wait.real.seen.length, wait.mine.seen.length]));
  const atTick = (line: string, es: Source): void => { if (line.includes('tick 3"')) es.close(); };
  const live = await same(c, "close() on a live stream: the stub's connection is cut and no later event arrives", "/live", { done: (t) => t.lines.some((l) => l.includes('tick 3"')), tailMs: 400, hook: atTick });
  check("live close: the stub saw its connection cut, and nothing arrived after the close, in both", bothRuns(live, (r) => r.seen[0]?.cut === true && !sawLine(r, 'tick 4"')), show([live.real.seen.map((x) => x.cut), live.mine.seen.map((x) => x.cut)]));
}

async function sizes(c: Clients): Promise<void> {
  const big = await same(c, "a burst of 5000 events in one write arrives whole and in order", "/burst", { done: endSeen, limitMs: 10_000 });
  check("burst: 5001 messages", messages(big.mine) === 5001, `${big.mine.trace.lines.length}`);
  const mib = await same(c, "a 1 MiB event arrives whole", "/big", { done: endSeen, limitMs: 10_000 });
  const digest = `<${ALL.length} chars sha1 ${createHash("sha1").update(ALL).digest("hex")}>`;
  check("1 MiB: the data is 1 MiB of x", mib.mine.trace.lines.length === 3 && mib.mine.trace.lines[1].includes(digest), (mib.mine.trace.lines[1] ?? "").slice(0, 120));
}

async function scenarios(c: Clients): Promise<void> {
  await eventShapes(c);
  await idsAndRetries(c);
  await failsForGood(c);
  await closing(c);
  await sizes(c);
}

/** Properties of the object itself that a caller reads. */
async function surface(c: Clients): Promise<void> {
  const real = c.real("/named");
  const mine = c.mine("/named");
  const shape = (es: Source): unknown => ({
    ready: es.readyState, constants: [es.CONNECTING, es.OPEN, es.CLOSED], statics: [EventSource.CONNECTING, EventSource.OPEN, EventSource.CLOSED],
    credentials: es.withCredentials, onopen: es.onopen, onmessage: es.onmessage, onerror: es.onerror, closeType: typeof es.close, add: typeof es.addEventListener,
  });
  check("surface: readyState, the three constants, withCredentials and the three handler attributes read as the reference's do", JSON.stringify(shape(real)) === JSON.stringify(shape(mine)), `${show(shape(real))} / ${show(shape(mine))}`);
  check("surface: url is the absolute URL, readyState is 0 before anything arrives", mine.url === new URL("/named", PAGE).href && mine.readyState === 0);
  let heard = 0;
  mine.addEventListener("ready", () => { heard += 1; });
  mine.addEventListener("ready", () => { heard += 10; });
  let viaMessage = 0;
  mine.onmessage = () => { viaMessage += 1; };
  const until = performance.now() + 3000;
  while (viaMessage < 3 && performance.now() < until) await sleep(10);
  check("surface: two listeners both hear a named event, and onmessage hears the three unnamed ones only (not `ready` or `exit`)", heard === 11 && viaMessage === 3, `heard ${heard}, onmessage ${viaMessage}`);
  real.close(); mine.close();
  check("surface: close() sets readyState 2, and calling it again changes nothing", mine.readyState === 2 && (mine.close(), mine.readyState === 2));
  let refused: unknown;
  try { await (async () => { const { daemonEvents } = await import("../web/transport/daemon_requests"); daemonEvents("http://elsewhere.invalid/x"); })(); } catch (err) { refused = err; }
  check("surface: a URL on another origin is refused with a TypeError", refused instanceof TypeError, show(String(refused)));
}

// ── what only the host does ───────────────────────────────────────────────────────────────────────

async function hostScenarios(daemonEvents: (url: string) => EventSource, stub: { socketPath: string; tcp: string }): Promise<void> {
  const waitFor = async (ok: () => boolean, ms = 3000): Promise<boolean> => { const stop = performance.now() + ms; while (!ok() && performance.now() < stop) await sleep(10); return ok(); };

  // A daemon that is not there: its socket does not exist, the connect fails, and the stream errors and tries again every 3000 ms,
  // as an EventSource does when its server is down; it opens within one wait of the daemon coming back.
  const dir = scratchDir("de-down-");
  const lateSocket = join(dir, "late.sock");
  const lateHost = recording(lateSocket);
  const lateChannel = new MessageChannel();
  attachWindow(hostEnd(lateChannel.port1), lateHost);
  deliver(lateChannel.port2);
  const t0 = performance.now();
  const down = daemonEvents("/named");
  const downLines: string[] = [];
  let openedAt = -1;
  down.onopen = () => { openedAt = performance.now() - t0; downLines.push("open"); };
  down.onerror = () => downLines.push(`error ${down.readyState}`);
  await waitFor(() => downLines.length > 0, 2000);
  check("down: with no daemon the stream errors at readyState 0 (CONNECTING) and does not open", downLines[0] === "error 0" && openedAt < 0, show(downLines));
  const late = http.createServer(stubHandler("unix"));
  if (existsSync(lateSocket)) unlinkSync(lateSocket);
  await new Promise<void>((resolve) => late.listen(lateSocket, resolve));
  const backAt = performance.now() - t0;
  await waitFor(() => openedAt >= 0, 5000);
  check("down: the stream opens within one reconnect wait (3000 ms) of the daemon coming back", openedAt >= 0 && openedAt - backAt < 3300, `back at ${backAt.toFixed(0)} ms, opened at ${openedAt.toFixed(0)} ms, ${downLines.join(", ")}`);
  down.close();
  lateHost.destroy();
  late.closeAllConnections();
  await new Promise<void>((resolve) => late.close(() => resolve()));

  // A host whose port closes under an open stream: the stream errors at readyState 0, waits with no port, and on the next port
  // reconnects with the last event ID.
  const host2 = recording(stub.socketPath);
  const first = new MessageChannel();
  const firstEnd = hostEnd(first.port1);
  attachWindow(firstEnd, host2);
  deliver(first.port2);
  seen.delete("unix /held-id");
  const lines: string[] = [];
  const held = daemonEvents("/held-id");
  held.onopen = () => lines.push("open");
  held.onerror = () => lines.push(`error ${held.readyState}`);
  held.onmessage = (ev) => lines.push(`message ${(ev).data as string}`);
  await waitFor(() => lines.includes("message first"));
  firstEnd.close();
  await waitFor(() => lines[lines.length - 1] === "error 0", 2000);
  check("port closed: the stream errors at readyState 0 and waits", lines[lines.length - 1] === "error 0" && held.readyState === 0, show(lines));
  await sleep(400);
  check("port closed: with no port it opens no second connection", seenOf("unix", "/held-id").length === 1, `${seenOf("unix", "/held-id").length} connection(s)`);
  const second = new MessageChannel();
  attachWindow(hostEnd(second.port1), host2);
  deliver(second.port2);
  await waitFor(() => lines.includes("message reconnect:42"), 4000);
  check("port closed: on the next port it reconnects, sending Last-Event-ID 42", lines.includes("message reconnect:42") && seenOf("unix", "/held-id")[1]?.lastEventId === "42", show(lines));
  held.close();
  host2.destroy();

  // Outside Electron: the real EventSource.
  fakeWindow.native.isElectron = false;
  try {
    const plain = daemonEvents(`${stub.tcp}/named`);
    check("outside Electron: daemonEvents is a real EventSource", plain instanceof EventSource, plain.constructor.name);
    plain.close();
  } finally { fakeWindow.native.isElectron = true; }
}

/** `DaemonRequests` the test can destroy. */
function recording(socketPath: string): DaemonLike & { destroy(): void } {
  const real = new DaemonRequests({ socketPath });
  return { request: (spec) => real.request(spec), openStream: (spec) => real.openStream(spec), destroy: () => real.destroy() };
}

/** A stream opened before the window's port arrives waits (nothing reaches the stub), and opens when the port does. */
async function beforeThePort(daemonEvents: (url: string) => EventSource, stubSocket: string, hosts: Array<{ destroy(): void }>): Promise<void> {
  const early = daemonEvents("/named");
  const lines: string[] = [];
  early.onopen = () => lines.push("open");
  early.onmessage = () => lines.push("message");
  await sleep(250);
  check("a stream opened before the port arrives waits: the stub saw no connection and the object is CONNECTING", seenOf("unix", "/named").length === 0 && early.readyState === 0 && lines.length === 0);
  const host = recording(stubSocket);
  hosts.push(host);
  const channel = new MessageChannel();
  attachWindow(hostEnd(channel.port1), host);
  deliver(channel.port2);
  const awaited = performance.now() + 3000;
  while (lines.length < 2 && performance.now() < awaited) await sleep(10);
  check("a stream opened before the port arrives opens and delivers when it does", lines[0] === "open" && lines.includes("message") && early.readyState === 1, show(lines));
  early.close();
  seen.delete("unix /named");
}

/** Chrome, as Playwright launches it, or null with the reason told. */
async function startChrome(): Promise<Browser | null> {
  try { return await chromium.launch({ channel: "chrome", headless: true }); } catch (err) { console.log(`INFO  Chrome could not start: ${(err as Error).message.split("\n")[0]}`); return null; }
}

async function main(): Promise<number> {
  mkdirSync(scratchDir("de-"), { recursive: true });
  if (typeof EventSource !== "function") throw new Error("this Node has no EventSource: run it with --experimental-eventsource (npm run test:daemon-events-parity)");
  const stub = await startStub(scratchDir("de-stub-"));
  const hosts: Array<{ destroy(): void }> = [];
  let browser: Browser | null = null;
  try {
    // `window` and `location` exist before the module loads, as in the page.
    const { daemonEvents } = await import("../web/transport/daemon_requests");
    await beforeThePort(daemonEvents, stub.socketPath, hosts);
    browser = await startChrome();
    const clients: Clients = { browser, tcp: stub.tcp, real: (route) => new EventSource(`${stub.tcp}${route}`), mine: (route) => daemonEvents(route) };
    await surface(clients);
    await scenarios(clients);
    await hostScenarios(daemonEvents, stub);
  } finally {
    for (const host of hosts) host.destroy();
    await browser?.close().catch(() => undefined);
    await stub.stop();
  }
  console.log(failures === 0 ? "daemon_events_parity: ok" : `daemon_events_parity: ${failures} check(s) FAILED`);
  return failures === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((err: unknown) => {
  console.error(`daemon_events_parity: FAIL (no verdict) — ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exit(2);
});
