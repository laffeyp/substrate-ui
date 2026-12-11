// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/fetch_json_parity.ts — the test of `ElectronSubstrateClient.fetchJson` (sprint 688).
//
// A Node script, no Electron. It runs `BrowserSubstrateClient` (the client `fetchJson` answered through before the
// window host) and `ElectronSubstrateClient` (the page's end of a pane's port) against the same routes and compares
// the two `FetchResult`s byte for byte (`JSON.stringify`, so key order counts). The Electron client's port is a real
// `MessageChannel`; its other end is the window host's own handler (`attachPane`, electron/window_host/main.ts) over
// a real `DaemonRequests` (Node `http` on a Unix socket), so what runs is the code the app runs but for Electron's
// own port class.
//
// Two servers, both started and stopped here: the daemon (`server.py` on a fresh state root: its TCP port for the
// browser client, its `daemon.sock` for the host) and a stub that answers one handler on a TCP port and on a Unix
// socket, for the answers the daemon does not make (an empty body, a byte-order mark, a refusal in each shape the
// client reads, a held route). The cases:
//   1. success, 404, a refused POST, a non-JSON 200 and the rest of the daemon's answer shapes: equal results;
//   2. the stub's shapes: empty 200, BOM, non-JSON 200, `failure_class`+`detail`, `error`, plain-text 500, a JSON
//      body that is `null`, a 2.9 MB body, a created 201: equal results;
//   3. what the host sends equals what `fetch` sent: method, `Content-Type`, `Content-Length`, the body's bytes
//      (unicode, `null`, `""`), a custom header, the request line (a space, a non-ASCII character, a fragment);
//   4. a connect that fails answers `{ok:false, status:0, failureClass:"network", detail:"Failed to fetch"}`;
//      `timeoutMs` is a deadline and a request that names none has none (the held turn POST);
//   5. each pane's answer lands in the pane that asked, with a slow answer to one and a fast one to another; a pane
//      closed as it sends `/end` (⌘W) still gets the daemon the request and its answer; a port that closes under
//      a request fails it; the host drops a malformed `fetch` and keeps serving.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import * as http from "node:http";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { setTimeout as sleep } from "node:timers/promises";
import { BrowserSubstrateClient, type FetchOpts,
  type FetchResult } from "../web/transport/substrate_client";
import { ElectronSubstrateClient, releasePaneClient } from "../web/transport/pane_port_client";
import { ROUTE_DEADLINES_MS, routeFamily } from "../web/transport/route_family";
import { NO_DEADLINE_MS, attachPane, type DaemonLike, type HostPort } from "../electron/window_host/main";
import { DaemonRequests, daemonSocketPath } from "../electron/window_host/requests";
import { scratchDir } from "./library/scratch_folders";
import { BASE_URL, ServerHandle } from "./shakeout/lib/server";

/** A Unix socket path is limited to sizeof(sun_path): 104 bytes on macOS (unix(4)). */
const SOCKET_PATH_LIMIT = 104;

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const show = (value: unknown): string => JSON.stringify(value)?.slice(0, 200) ?? String(value);

// ── the window's side, in Node ────────────────────────────────────────────────────────────────────

/** `ElectronSubstrateClient` reads the page's `window` for the one listener that takes a pane's port from the preload. */
type PortListener = (ev: { source: unknown; ports: unknown[]; data: unknown }) => void;
const portListeners: PortListener[] = [];
const fakeWindow = { addEventListener: (type: string, listener: PortListener) => { if (type === "message") portListeners.push(listener); } };
(globalThis as unknown as { window: unknown }).window = fakeWindow;

/** The host's end of a Node port, as the host reads Electron's `MessagePortMain`: `on("message")` hands `{ data }`. */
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

interface Pane { client: ElectronSubstrateClient; host: HostPort & { closed: boolean }; pane: number }

let nextPane = 0;
/** One pane: a client, its port delivered the way the preload does, and the host serving the other end on `daemon`. */
function openPane(daemon: DaemonLike): Pane {
  const pane = ++nextPane;
  const client = new ElectronSubstrateClient(pane);
  const channel = new MessageChannel();
  const host = hostEnd(channel.port1);
  attachPane(pane, host, daemon);
  portListeners[0]({ source: fakeWindow, ports: [channel.port2], data: { hostPort: { link: "pane", window: 1, pane } } });
  return { client, host, pane };
}

/** `DaemonRequests` with every spec it was handed kept, to read the deadline the host chose. */
function recording(socketPath: string): DaemonLike & { specs: Array<{ path: string; method?: string; deadlineMs: number }>; destroy(): void } {
  const real = new DaemonRequests({ socketPath });
  const specs: Array<{ path: string; method?: string; deadlineMs: number }> = [];
  return {
    specs,
    request: (spec) => { specs.push({ path: spec.path, method: spec.method, deadlineMs: spec.deadlineMs }); return real.request(spec); },
    openStream: (spec) => real.openStream(spec),
    destroy: () => real.destroy(),
  };
}

// ── the stub ──────────────────────────────────────────────────────────────────────────────────────

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const BIG = JSON.stringify({ rows: Array.from({ length: 30_000 }, (_, index) => ({ index, text: `row ${index} é✓ ${"x".repeat(60)}` })) });

/** What the stub saw of each request: the connection that carried it, and whether it was cut before it was answered. */
const seen: Array<{ url: string; method: string; cut: boolean }> = [];

/** What a route of the stub is handed: the request, its body and the replies it can make. */
interface Call { req: http.IncomingMessage; res: http.ServerResponse; url: URL; body: Buffer; send: (status: number, payload: string | Buffer, type?: string) => void }

const slowRoute = ({ url, send }: Call): void => { setTimeout(() => send(200, JSON.stringify({ who: url.searchParams.get("who") })), Number(url.searchParams.get("ms") ?? "0")); };

/** A path whose route family has no deadline: a turn's POST (web/transport/route_family.ts `ROUTE_DEADLINES_MS`, family `turn`). The stub answers it
 *  as it answers `/slow`, after `ms`, so the request is held the way the daemon holds a turn until it parks. */
const TURN_PATH = "/api/session/s_stub/turn";
const turnHasNoDeadline = (): boolean => ROUTE_DEADLINES_MS[routeFamily(TURN_PATH)] === null;
const heldUntilAnswered = (answer: FetchResult<{ who: string }>, since: number, ms: number): boolean => answer.ok && answer.data.who === "turn" && Date.now() - since >= ms;

const stubRoutes: Record<string, (call: Call) => void> = {
  "/empty": ({ res }) => { res.writeHead(200); res.end(); },
  "/bom": ({ send }) => send(200, Buffer.concat([BOM, Buffer.from('{"a":"é✓"}', "utf8")])),
  "/text200": ({ send }) => send(200, "not json at all", "text/plain"),
  "/created": ({ send }) => send(201, '{"ok":true,"id":7}'),
  "/err-class": ({ send }) => send(422, '{"failure_class":"bad_input","detail":"x is wrong","error":"ignored"}'),
  "/err-error": ({ send }) => send(400, '{"error":"nope"}'),
  "/err-plain": ({ send }) => send(500, "boom", "text/plain"),
  "/err-fields-absent": ({ send }) => send(409, '{"x":1}'),
  "/err-null": ({ send }) => send(400, "null"),
  "/err-empty": ({ res }) => { res.writeHead(503); res.end(); },
  "/null": ({ send }) => send(200, "null"),
  "/big": ({ send }) => send(200, BIG),
  "/echo": ({ req, body, send }) => send(200, JSON.stringify({
    method: req.method, url: req.url, contentType: req.headers["content-type"] ?? null,
    contentLength: req.headers["content-length"] ?? null, xTest: req.headers["x-test"] ?? null, body: body.toString("utf8"),
  })),
  "/slow": slowRoute,
  [TURN_PATH]: slowRoute,
  "/hold": () => undefined, // answered never
};

function stubHandler(req: http.IncomingMessage, res: http.ServerResponse): void {
  const url = new URL(req.url ?? "/", "http://stub.invalid");
  const record = { url: req.url ?? "", method: req.method ?? "", cut: false };
  seen.push(record);
  res.on("close", () => { if (!res.writableFinished) record.cut = true; });
  const chunks: Buffer[] = [];
  req.on("data", (chunk: Buffer) => chunks.push(chunk));
  req.on("end", () => {
    const send: Call["send"] = (status, payload, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(payload);
    };
    (stubRoutes[url.pathname] ?? (({ send: reply }: Call) => reply(404, '{"error":"no such route"}')))({ req, res, url, body: Buffer.concat(chunks), send });
  });
}

async function startStub(dir: string): Promise<{ tcp: string; socketPath: string; stop: () => Promise<void> }> {
  const onTcp = http.createServer(stubHandler);
  const onUnix = http.createServer(stubHandler);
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

// ── the comparison ────────────────────────────────────────────────────────────────────────────────

interface Target { name: string; browser: BrowserSubstrateClient; pane: Pane }

/** Both clients ask `path` with `opts`; the results must be the same bytes. */
async function same(target: Target, label: string, path: string, opts?: FetchOpts): Promise<[FetchResult<unknown>, FetchResult<unknown>]> {
  const browser = await target.browser.fetchJson<unknown>(path, opts);
  const electron = await target.pane.client.fetchJson<unknown>(path, opts);
  const a = JSON.stringify(browser);
  const b = JSON.stringify(electron);
  check(`${target.name}: ${label}`, a === b, a === b ? show(browser) : `browser ${show(browser)}; electron ${show(electron)}`);
  return [browser, electron];
}

async function compareDaemon(target: Target): Promise<void> {
  const [ok] = await same(target, "GET a route that answers 200", "/api/bundles");
  check("daemon: that answer is a success", ok.ok === true);
  await same(target, "GET a route that is not there (404)", "/api/no-such-route");
  await same(target, "GET the page (a 200 that is not JSON)", "/");
  await same(target, "POST that the route refuses (400, empty body)", "/api/workspaces", { method: "POST", body: {} });
  await same(target, "POST to a route that is not there (404 with a body)", "/api/no-such-endpoint", { method: "POST", body: { text: "héllo ✓" } });
  await same(target, "PATCH on a session that is not there", "/api/session/s_nope", { method: "PATCH", body: { length: "terse" } });
  await same(target, "POST a turn to a session that is not there", "/api/session/s_nope/turn", { method: "POST", body: { text: "hi" } });
  await same(target, "GET a session that is not there", "/api/session/s_nope");
  await same(target, "GET the sessions (200, JSON)", "/api/session");
  await same(target, "GET the models roster", "/api/models");
  await same(target, "DELETE (a verb the daemon may not route)", "/api/session/s_nope", { method: "DELETE" });
}

async function compareStub(target: Target): Promise<void> {
  for (const [label, path] of [
    ["an empty 200 (data null)", "/empty"],
    ["a 200 body with a leading byte-order mark", "/bom"],
    ["a 200 that is not JSON", "/text200"],
    ["a 201 with a body", "/created"],
    ["a 422 with failure_class and detail (and an error it ignores)", "/err-class"],
    ["a 400 with an error field", "/err-error"],
    ["a 500 with a plain-text body", "/err-plain"],
    ["a 409 whose JSON has neither field", "/err-fields-absent"],
    ["a 400 whose body is null", "/err-null"],
    ["a 503 with no body", "/err-empty"],
    ["a 200 whose body is null", "/null"],
    ["a 2.9 MB body", "/big"],
  ] as const) await same(target, label, path);
  const big = JSON.stringify(await target.pane.client.fetchJson<unknown>("/big"));
  check("stub: the 2.9 MB answer is whole", big === `{"ok":true,"data":${BIG}}`, `${big.length} characters of result, ${BIG.length} sent`);
}

/** What the host sends is what `fetch` sent: the stub echoes the parts of the request the page can set. */
async function compareRequests(target: Target): Promise<void> {
  await same(target, "the request line: a space, a non-ASCII character, a fragment, dot segments", "/x/../echo?q=a b é&r=%41#frag");
  await same(target, "a POST body with unicode", "/echo", { method: "POST", body: { text: "héllo ✓  ", n: [1, 2, { a: null }] } });
  await same(target, "a POST body that is null", "/echo", { method: "POST", body: null });
  await same(target, "a POST body that is the empty string", "/echo", { method: "POST", body: "" });
  await same(target, "a POST body that is 0", "/echo", { method: "POST", body: 0 });
  await same(target, "a custom header and a PATCH", "/echo", { method: "PATCH", body: { a: 1 }, headers: { "X-Test": "yes" } });
  await same(target, "a DELETE with no body", "/echo", { method: "DELETE" });
  await same(target, "a GET with a header and no body", "/echo", { headers: { "X-Test": "only" } });
  const sent = await target.pane.client.fetchJson<{ contentLength: string; body: string }>("/echo", { method: "POST", body: { text: "é✓" } });
  check("the Content-Length is the bytes of the body, not its characters", sent.ok && sent.data.body === '{"text":"é✓"}' && sent.data.contentLength === String(Buffer.byteLength('{"text":"é✓"}')), show(sent));
}

// ── failures and deadlines ────────────────────────────────────────────────────────────────────────

async function checkFailures(dir: string, stubSocket: string, stubUrl: string): Promise<void> {
  const nowhere = openPane(recording(join(dir, "nothing-listens-here.sock")));
  const failed = await nowhere.client.fetchJson<unknown>("/api/bundles");
  const want = { ok: false, status: 0, failureClass: "network", detail: "Failed to fetch" };
  check("failure: a daemon that cannot be reached answers a network failure with Chromium's text", JSON.stringify(failed) === JSON.stringify(want), show(failed));
  const dead = await new BrowserSubstrateClient("http://127.0.0.1:1").fetchJson<unknown>("/api/bundles");
  check("failure: the browser client's answer has the same status and class (its detail is its engine's text)", !dead.ok && dead.status === 0 && dead.failureClass === "network", show(dead));

  const daemon = recording(stubSocket);
  const pane = openPane(daemon);
  const t0 = performance.now();
  const timed = await pane.client.fetchJson<unknown>("/hold", { timeoutMs: 300 });
  const took = performance.now() - t0;
  check("deadline: a request that names timeoutMs ends at it, as a typed timeout",
    JSON.stringify(timed) === JSON.stringify({ ok: false, status: 0, failureClass: "timeout", detail: "timed out after 300 ms (GET /hold)" }) && took >= 290 && took < 1500,
    `${show(timed)} after ${took.toFixed(0)} ms`);
  const held = Date.now();
  // Sprint 692: a request that names none has its family's deadline, and the turn's family has none. The path is a turn's (sprint 701; the
  // check used `/slow`, which sprint 696 made family `other`, 30 s), so the family is the one that has none and nothing is set for the request.
  const slow = await pane.client.fetchJson<{ who: string }>(`${TURN_PATH}?who=turn&ms=1500`, { method: "POST", body: { text: "go" } });
  check("deadline: a request that names none waits for its answer (the turn POST, held until the turn parks)",
    turnHasNoDeadline() && heldUntilAnswered(slow, held, 1400), `family ${routeFamily(TURN_PATH)}; ${show(slow)} after ${Date.now() - held} ms`);
  const noneSpec = daemon.specs.find((spec) => spec.path.startsWith(TURN_PATH));
  check("deadline: the host's deadline for a family with none is the longest a timer takes (about 24.8 days)", noneSpec?.deadlineMs === NO_DEADLINE_MS && NO_DEADLINE_MS > 2_000_000_000, String(noneSpec?.deadlineMs));
  void stubUrl;
}

// ── panes ─────────────────────────────────────────────────────────────────────────────────────────

async function checkPanes(stubSocket: string): Promise<void> {
  const daemon = recording(stubSocket);
  const one = openPane(daemon);
  const two = openPane(daemon);
  const t0 = Date.now();
  const late = two.client.fetchJson<{ who: string }>("/slow?who=pane-two&ms=900");
  const early = one.client.fetchJson<{ who: string }>("/slow?who=pane-one&ms=100");
  const first = await early;
  const firstAt = Date.now() - t0;
  const second = await late;
  const secondAt = Date.now() - t0;
  check("panes: each answer lands in the pane that asked, the slow one after the fast one",
    first.ok && first.data.who === "pane-one" && second.ok && second.data.who === "pane-two" && firstAt < 700 && secondAt >= 850,
    `pane one ${show(first)} at ${firstAt} ms; pane two ${show(second)} at ${secondAt} ms`);

  // ⌘W: the pane posts `/end` and is dropped in the same tick (App.tsx closePaneNow).
  const closing = openPane(daemon);
  const before = seen.length;
  const end = closing.client.fetchJson<{ who: string }>("/slow?who=end&ms=300", { method: "POST", body: { source: "user_close" } });
  releasePaneClient(closing.pane);
  const answer = await end;
  await sleep(100);
  const request = seen.slice(before).find((entry) => entry.url.startsWith("/slow?who=end"));
  check("close: a request sent as its pane closes reaches the daemon whole and is answered", answer.ok && answer.data.who === "end" && request !== undefined && !request.cut, `${show(answer)}; the stub saw ${show(request)}`);
  check("close: the pane's port closes once its answer has landed", closing.host.closed);

  // The host dies under a request: the port closes.
  const doomed = openPane(daemon);
  const pending = doomed.client.fetchJson<unknown>("/hold");
  await sleep(100);
  doomed.host.close();
  const lost = await Promise.race([pending, sleep(2000).then(() => "no answer")]);
  check("close: a port that closes under a request fails it as a dropped connection fails a fetch", JSON.stringify(lost) === JSON.stringify({ ok: false, status: 0, failureClass: "network", detail: "Failed to fetch" }), show(lost));

  await checkMalformed(daemon);
}

/** A page script can post anything on its pane's port; the host drops what is not a request the client makes and keeps serving. */
async function checkMalformed(daemon: ReturnType<typeof recording>): Promise<void> {
  const channel = new MessageChannel();
  attachPane(900, hostEnd(channel.port1), daemon);
  const replies: unknown[] = [];
  channel.port2.on("message", (data: unknown) => replies.push(data));
  const before = seen.length;
  const bad: unknown[] = [
    { op: "fetch", id: "a", method: "TRACE", path: "/echo" },
    { op: "fetch", id: "b", method: "GET", path: "echo" },
    { op: "fetch", id: "c", method: "GET", path: "/echo", headers: { "X-Test": "a\r\nInjected: 1" } },
    { op: "fetch", id: "d", method: "GET", path: "/echo", headers: { "Bad Name": "x" } },
    { op: "fetch", id: "e", method: "GET", path: "/echo", body: 5 },
    { op: "fetch", id: "f", method: "GET", path: "/echo", timeoutMs: -1 },
    { op: "fetch", id: "g", method: "GET", path: "/echo", timeoutMs: "soon" },
    { op: "fetch", method: "GET", path: "/echo" },
    { op: "fetch", id: 5, method: "GET", path: "/echo" },
    { op: "fetch" },
    // sprint 692: a request names its route family and whether a close leaves it running; each of these lacks or garbles one
    { op: "fetch", id: "h", method: "GET", path: "/echo", survives: false },
    { op: "fetch", id: "i", method: "GET", path: "/echo", family: "nothing", survives: false },
    { op: "fetch", id: "j", method: "GET", path: "/echo", family: "files" },
  ];
  // The ten above each have a family and survives, so each is refused for its own fault and not for lacking those.
  const named = bad.map((message, index) => (index < 10 ? { family: "files", survives: false, ...(message as object) } : message));
  for (const message of named) channel.port2.postMessage(message);
  channel.port2.postMessage({ op: "ping", id: "alive", t: 1 });
  await sleep(300);
  const answered = replies.some((reply) => (reply as { ev?: string; id?: string }).ev === "pong" && (reply as { id?: string }).id === "alive");
  check("malformed: thirteen messages the client never sends reach the daemon as no request and draw no reply, and the host still answers", seen.length === before && replies.length === 1 && answered, `${seen.length - before} requests, ${replies.length} replies`);
  channel.port2.postMessage({ op: "fetch", id: "ok", method: "GET", path: "/echo?after=1", family: "files", survives: false });
  await sleep(300);
  check("malformed: a good request after them is answered", replies.some((reply) => (reply as { id?: string; ev?: string }).id === "ok" && (reply as { ev?: string }).ev === "response"), show(replies.at(-1)));
  channel.port2.close();
}

// ── main ──────────────────────────────────────────────────────────────────────────────────────────

async function main(): Promise<number> {
  const dir = scratchDir("fj-");
  mkdirSync(dir, { recursive: true });
  delete process.env.SUBSTRATE_DAEMON_SOCK;
  const server = new ServerHandle();
  const daemonSocket = daemonSocketPath({ SUBSTRATE_HOME: server.substrateHome });
  if (daemonSocket.length >= SOCKET_PATH_LIMIT) throw new Error(`the daemon's socket path is ${daemonSocket.length} bytes; a Unix socket allows ${SOCKET_PATH_LIMIT - 1}: ${daemonSocket}`);
  const stub = await startStub(dir);
  const hosts: Array<{ destroy(): void }> = [];
  try {
    await server.start();
    const stubHost = recording(stub.socketPath);
    const daemonHost = recording(daemonSocket);
    hosts.push(stubHost, daemonHost);
    const onStub: Target = { name: "stub", browser: new BrowserSubstrateClient(stub.tcp), pane: openPane(stubHost) };
    const onDaemon: Target = { name: "daemon", browser: new BrowserSubstrateClient(BASE_URL), pane: openPane(daemonHost) };
    await compareDaemon(onDaemon);
    await compareStub(onStub);
    await compareRequests(onStub);
    await checkFailures(dir, stub.socketPath, stub.tcp);
    await checkPanes(stub.socketPath);
  } finally {
    for (const host of hosts) host.destroy();
    await stub.stop();
    await server.stop();
  }
  console.log(failures === 0 ? "fetch_json_parity: ok" : `fetch_json_parity: ${failures} check(s) FAILED`);
  return failures === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((err: unknown) => {
  console.error(`fetch_json_parity: FAIL (no verdict) — ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exit(2);
});
