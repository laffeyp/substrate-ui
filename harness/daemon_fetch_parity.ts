// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/daemon_fetch_parity.ts — the test of `daemonFetch` over the window's link (sprint 690).
//
// A Node script, no Electron, in the method of harness/fetch_json_parity.ts. It runs `fetch` (what `daemonFetch` was before
// the window host) and `daemonFetch` (the page's end of the window's port, web/transport/window_link.ts) against the same routes
// and compares the two `Response`s: status, statusText, ok, every header, and the body as text, as JSON and as bytes. The
// page's port is a real `MessageChannel`; its other end is the window host's own handler (`attachWindow`,
// electron/window_host/main.ts) over a real `DaemonRequests` (Node `http` on a Unix socket).
//
// Two servers, both started and stopped here: the daemon (`server.py` on a fresh state root) and a stub that answers one
// handler on a TCP port (for `fetch`) and on a Unix socket (for the host). The cases:
//   1. text, JSON and a created answer: equal status, statusText, ok, headers, text() and json();
//   2. binary: every byte value 0 to 255 in each order, a 1 MiB block of them, and a body that is not UTF-8, each equal to
//      what `fetch` read and to the bytes the stub sent; a 204 with no body;
//   3. a 404 from the stub and from the daemon, a refused PUT, the daemon's own routes;
//   4. what the host sends equals what `fetch` sent: PUT, a string body's default Content-Type, a body in unicode;
//   5. an abort ends the request in the host (the stub sees the connection cut), rejects with the signal's reason, and an
//      abort before the call sends nothing; a connect that fails rejects with TypeError, as `fetch` does;
//   6. a request made before the port arrives waits and is sent when it does; a port posted by any source but the window is
//      not taken; outside Electron the call is `fetch`.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import * as http from "node:http";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { setTimeout as sleep } from "node:timers/promises";
import { attachWindow, type DaemonLike, type HostPort } from "../electron/window_host/main";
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
const show = (value: unknown): string => JSON.stringify(value)?.slice(0, 240) ?? String(value);

// ── the window's side, in Node ────────────────────────────────────────────────────────────────────

type PortListener = (ev: { source: unknown; ports: unknown[]; data: unknown }) => void;
const portListeners: PortListener[] = [];
const fakeWindow = {
  native: { isElectron: true },
  addEventListener: (type: string, listener: PortListener) => { if (type === "message") portListeners.push(listener); },
};
(globalThis as unknown as { window: unknown }).window = fakeWindow;
/** What the preload does with the port main posts: the window message `window_link.ts` listens for. */
const deliver = (port: unknown, source: unknown = fakeWindow, link = "window"): void => {
  for (const listener of portListeners) listener({ source, ports: [port], data: { hostPort: { link, window: 1 } } });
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

/** Every byte value, in order, and in the reverse order. */
const ALL_BYTES = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
const ALL_BYTES_REVERSED = Buffer.from([...ALL_BYTES].reverse());
/** 1 MiB in which byte i is (i * 7 + i / 251) mod 256, so every value appears and runs differ. */
const BLOCK = Buffer.from(Array.from({ length: 1 << 20 }, (_, i) => (i * 7 + Math.floor(i / 251)) & 0xff));
/** Bytes that are not UTF-8: a lone continuation byte, a truncated sequence, an overlong form. */
const NOT_UTF8 = Buffer.from([0x68, 0x69, 0x80, 0xc3, 0x28, 0xe2, 0x82, 0xc0, 0xaf, 0xff, 0xfe]);

/** What the stub saw of each request, and whether its connection was cut before it was answered. */
const seen: Array<{ url: string; method: string; cut: boolean }> = [];

interface Call { req: http.IncomingMessage; res: http.ServerResponse; url: URL; body: Buffer; send: (status: number, payload: string | Buffer, type?: string) => void }

const stubRoutes: Record<string, (call: Call) => void> = {
  "/text": ({ send }) => send(200, "héllo ✓ plain text\n", "text/plain; charset=utf-8"),
  "/json": ({ send }) => send(200, JSON.stringify({ a: [1, 2, { b: null }], c: "é✓" })),
  "/created": ({ send }) => send(201, '{"ok":true,"id":7}'),
  "/nobody": ({ res }) => { res.writeHead(204); res.end(); },
  "/empty": ({ res }) => { res.writeHead(200); res.end(); },
  "/bytes-ordered": ({ send }) => send(200, ALL_BYTES, "application/octet-stream"),
  "/bytes-reversed": ({ send }) => send(200, ALL_BYTES_REVERSED, "application/octet-stream"),
  "/bytes-block": ({ send }) => send(200, BLOCK, "application/octet-stream"),
  "/not-utf8": ({ send }) => send(200, NOT_UTF8, "text/plain"),
  "/refuse": ({ send }) => send(409, '{"error":"hash changed"}'),
  "/repeat": ({ res }) => { res.writeHead(200, { "Content-Type": "text/plain", "X-Twice": ["one", "two"] }); res.end("x"); },
  "/echo": ({ req, body, send }) => send(200, JSON.stringify({
    method: req.method, url: req.url, contentType: req.headers["content-type"] ?? null,
    contentLength: req.headers["content-length"] ?? null, xTest: req.headers["x-test"] ?? null, body: body.toString("utf8"),
  })),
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
    const send: Call["send"] = (status, payload, type = "application/json") => { res.writeHead(status, { "Content-Type": type }); res.end(payload); };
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

type DaemonFetch = (input: string, init?: RequestInit) => Promise<Response>;

interface Seen { status: number; statusText: string; ok: boolean; headers: Array<[string, string]>; bytes: Buffer; text: string }

/** Everything a caller can read of a `Response`, read from clones so each way of reading starts from the whole body. */
async function readAll(r: Response): Promise<Seen> {
  const headers = [...r.headers].filter(([name]) => name !== "date").sort(([a], [b]) => a.localeCompare(b));
  return { status: r.status, statusText: r.statusText, ok: r.ok, headers, bytes: Buffer.from(await r.clone().arrayBuffer()), text: await r.clone().text() };
}

interface Target { name: string; base: string; daemonFetch: DaemonFetch }

/** `fetch` of the base URL and `daemonFetch` of the path ask the same route with the same options; every part must be equal. */
async function same(target: Target, label: string, path: string, init?: RequestInit): Promise<{ via: Seen; ref: Seen }> {
  const ref = await readAll(await fetch(target.base + path, init));
  const via = await readAll(await target.daemonFetch(path, init));
  const names = (s: Seen): string => s.headers.map(([n]) => n).join(",");
  const fields: Array<[string, boolean]> = [
    ["status", via.status === ref.status], ["statusText", via.statusText === ref.statusText], ["ok", via.ok === ref.ok],
    ["header names", names(via) === names(ref)], ["header values", JSON.stringify(via.headers.filter(([n]) => n !== "keep-alive")) === JSON.stringify(ref.headers.filter(([n]) => n !== "keep-alive"))],
    ["bytes", via.bytes.equals(ref.bytes)], ["text()", via.text === ref.text],
  ];
  const bad = fields.filter(([, held]) => !held).map(([name]) => name);
  check(`${target.name}: ${label}`, bad.length === 0, bad.length === 0 ? `${via.status} ${via.statusText}, ${via.bytes.length} bytes` : `differs in ${bad.join(", ")}; fetch ${show({ ...ref, bytes: ref.bytes.length })}; daemonFetch ${show({ ...via, bytes: via.bytes.length })}`);
  return { via, ref };
}

async function compareText(t: Target): Promise<void> {
  const { via } = await same(t, "text, with unicode", "/text");
  check("text: text() is the sent text", via.text === "héllo ✓ plain text\n");
  const json = await same(t, "JSON", "/json");
  check("json: the body parses to the sent value", JSON.stringify(JSON.parse(json.via.text)) === JSON.stringify({ a: [1, 2, { b: null }], c: "é✓" }));
  await same(t, "a 201", "/created");
  await same(t, "an empty 200", "/empty");
  await same(t, "a header the server sent twice", "/repeat");
  const r = await t.daemonFetch("/json");
  check("json: Response.json() resolves to the value", JSON.stringify(await r.json()) === JSON.stringify({ a: [1, 2, { b: null }], c: "é✓" }));
}

async function compareBinary(t: Target): Promise<void> {
  const ordered = await same(t, "every byte value 0 to 255, in order", "/bytes-ordered");
  check("binary: the bytes are exactly 0..255", ordered.via.bytes.equals(ALL_BYTES), `${ordered.via.bytes.length} bytes`);
  const reversed = await same(t, "every byte value, reversed", "/bytes-reversed");
  check("binary: the bytes are exactly 255..0", reversed.via.bytes.equals(ALL_BYTES_REVERSED));
  const block = await same(t, "a 1 MiB block holding every value", "/bytes-block");
  check("binary: the 1 MiB block is whole", block.via.bytes.equals(BLOCK), `${block.via.bytes.length} bytes`);
  const bad = await same(t, "a body that is not UTF-8 (text() decodes it as fetch does)", "/not-utf8");
  check("binary: its bytes are the sent bytes, its text carries replacement characters", bad.via.bytes.equals(NOT_UTF8) && bad.via.text.includes("�"), show(bad.via.text));
  const buf = await (await t.daemonFetch("/bytes-ordered")).arrayBuffer();
  check("binary: arrayBuffer() is an ArrayBuffer of exactly 256 bytes", buf instanceof ArrayBuffer && buf.byteLength === 256 && Buffer.from(buf).equals(ALL_BYTES), `${buf.byteLength}`);
  const none = await t.daemonFetch("/nobody");
  check("binary: a 204 has no body, as fetch's has none", none.status === 204 && none.ok && (await none.arrayBuffer()).byteLength === 0);
}

async function compareStubStatuses(stub: Target): Promise<void> {
  const missing = await same(stub, "a 404 from the stub", "/no-such-route");
  check("404: not ok, status 404, the body is the stub's", !missing.via.ok && missing.via.status === 404 && missing.via.text === '{"error":"no such route"}');
  await same(stub, "a refused PUT (409)", "/refuse", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" });
}

async function compareDaemon(daemon: Target): Promise<void> {
  const real = await same(daemon, "a 404 from the daemon", "/api/no-such-route");
  check("404: the daemon's refusal reads as one", !real.via.ok && real.via.status === 404, `${real.via.status} ${real.via.statusText}`);
  await same(daemon, "the daemon's models roster", "/api/bundles");
  await same(daemon, "the daemon's page (HTML)", "/");
  await same(daemon, "a session the daemon does not have", "/api/session/s_nope");
  await same(daemon, "a PUT the daemon refuses", "/api/session/s_nope/file?path=a.txt", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "x", view: "editor" }) });
  await same(daemon, "a POST with no body (the sign-in card's start and close)", "/api/cli/nope/pty/start", { method: "POST" });
}

/** What the host sends is what `fetch` sent: the stub echoes the parts of the request a caller can set. */
async function compareRequests(t: Target): Promise<void> {
  await same(t, "a PUT with a JSON body and a header", "/echo?q=a b é#frag", { method: "PUT", headers: { "Content-Type": "application/json", "X-Test": "yes" }, body: JSON.stringify({ text: "héllo ✓", n: [1, { a: null }] }) });
  await same(t, "a POST whose string body names no Content-Type (fetch sends text/plain;charset=UTF-8)", "/echo", { method: "POST", body: "\x03\x1b[A keys" });
  await same(t, "a POST with no body", "/echo", { method: "POST" });
  await same(t, "a GET", "/echo?x=1");
  await same(t, "a DELETE", "/echo", { method: "DELETE" });
  await same(t, "a lowercase method", "/echo", { method: "put", body: "z" });
  const r = await (await t.daemonFetch("/echo", { method: "POST", body: "é✓" })).json() as { contentLength: string; contentType: string; body: string };
  check("request: Content-Length is the bytes of the body, and the type is text/plain;charset=UTF-8", r.contentLength === String(Buffer.byteLength("é✓")) && r.contentType === "text/plain;charset=UTF-8" && r.body === "é✓", show(r));
}

// ── failures, aborts, the port ────────────────────────────────────────────────────────────────────

async function checkAborts(t: Target): Promise<void> {
  const before = seen.length;
  const ac = new AbortController();
  const t0 = performance.now();
  const held = t.daemonFetch("/hold", { signal: ac.signal });
  const outcome = held.then(() => "resolved" as const, (err: unknown) => err);
  await sleep(150);
  check("abort: the host sent the request and the stub holds it", seen.slice(before).some((entry) => entry.url === "/hold" && !entry.cut));
  ac.abort();
  const err = await outcome;
  const took = performance.now() - t0;
  check("abort: the call rejects with the signal's reason (an AbortError)", err instanceof DOMException && err.name === "AbortError" && err === ac.signal.reason, show(String(err)));
  await sleep(150);
  check("abort: the host cancelled the request, the stub's connection was cut", seen.slice(before).find((entry) => entry.url === "/hold")?.cut === true, `${took.toFixed(0)} ms`);

  const reasoned = new AbortController();
  const withReason = t.daemonFetch("/hold", { signal: reasoned.signal }).catch((e: unknown) => e);
  await sleep(100);
  reasoned.abort(new Error("the pane closed"));
  const why = await withReason;
  check("abort: a reason the caller gave is what rejects", why instanceof Error && why.message === "the pane closed", show(String(why)));

  const count = seen.length;
  const gone = new AbortController();
  gone.abort();
  const already = await t.daemonFetch("/echo", { signal: gone.signal }).catch((e: unknown) => e);
  await sleep(100);
  check("abort: a signal aborted before the call rejects and sends nothing", already instanceof DOMException && already.name === "AbortError" && seen.length === count, `${seen.length - count} requests`);

  const late = new AbortController();
  const done = await t.daemonFetch("/json", { signal: late.signal });
  late.abort();
  check("abort: an abort after the answer changes nothing", (await done.json() as { c: string }).c === "é✓");

}

/** The `daemonFetch` under test, set once the module is loaded (it is imported after `window` exists). */
const daemonFetchRef: { current: DaemonFetch } = { current: () => Promise.reject(new Error("not set")) };

/** A window whose host cannot reach the daemon: its socket is not there. */
async function checkFailure(): Promise<void> {
  const channel = new MessageChannel();
  const host = recording("/nonexistent/daemon.sock");
  attachWindow(hostEnd(channel.port1), host);
  deliver(channel.port2);
  const err = await daemonFetchRef.current("/api/bundles").catch((e: unknown) => e);
  check("failure: a daemon that cannot be reached rejects with TypeError('Failed to fetch'), as fetch does", err instanceof TypeError && err.message === "Failed to fetch", show(String(err)));
  const dead = await fetch("http://127.0.0.1:1/").catch((e: unknown) => e);
  check("failure: fetch itself rejects with a TypeError there", dead instanceof TypeError, show(String(dead)));
  host.destroy();
}

async function checkRefusals(): Promise<void> {
  const call = daemonFetchRef.current;
  const cases: Array<[string, Promise<unknown>]> = [
    ["a method the host does not send", call("/echo", { method: "HEAD" }).catch((e: unknown) => e)],
    ["a body that is not a string", call("/echo", { method: "POST", body: new Uint8Array([1]) }).catch((e: unknown) => e)],
    ["a header value with a line break", call("/echo", { headers: { "X-Test": "a\r\nb" } }).catch((e: unknown) => e)],
    ["a path that is not a path", call("echo").catch((e: unknown) => e)],
  ];
  for (const [label, outcome] of cases) {
    const err = await Promise.race([outcome, sleep(1000).then(() => "no answer")]);
    check(`refusal: ${label} rejects with a TypeError at once`, err instanceof TypeError, show(String(err)));
  }
}

/** Outside Electron (a plain browser tab, `vm_smoke`) `daemonFetch` is `fetch`, with the same arguments. */
async function checkOutsideElectron(daemonFetch: DaemonFetch): Promise<void> {
  const calls: Array<[unknown, unknown]> = [];
  const real = globalThis.fetch;
  globalThis.fetch = ((input: unknown, init: unknown) => { calls.push([input, init]); return Promise.resolve(new Response("plain")); });
  fakeWindow.native.isElectron = false;
  try {
    const init = { method: "POST", body: "x" };
    const r = await daemonFetch("/api/anything", init);
    check("outside Electron: daemonFetch is fetch, called with the same arguments", calls.length === 1 && calls[0][0] === "/api/anything" && calls[0][1] === init && (await r.text()) === "plain");
  } finally {
    fakeWindow.native.isElectron = true;
    globalThis.fetch = real;
  }
}

async function main(): Promise<number> {
  const dir = scratchDir("df-");
  mkdirSync(dir, { recursive: true });
  delete process.env.SUBSTRATE_DAEMON_SOCK;
  const server = new ServerHandle();
  const daemonSocket = daemonSocketPath({ SUBSTRATE_HOME: server.substrateHome });
  if (daemonSocket.length >= SOCKET_PATH_LIMIT) throw new Error(`the daemon's socket path is ${daemonSocket.length} bytes; a Unix socket allows ${SOCKET_PATH_LIMIT - 1}: ${daemonSocket}`);
  const stub = await startStub(dir);
  const hosts: Array<{ destroy(): void }> = [];
  try {
    await server.start();
    // `window` exists before the module loads, as in the page: the listener installs at import.
    const { daemonFetch } = await import("../web/transport/daemon_requests");
    daemonFetchRef.current = daemonFetch;

    // 1. A request made before the port arrives waits, and is sent when it does.
    const stubHost = recording(stub.socketPath);
    hosts.push(stubHost);
    const early = daemonFetch("/json").then((r) => r.json() as Promise<{ c: string }>);
    await sleep(200);
    const waiting = seen.length;
    const stubChannel = new MessageChannel();
    const stubHostPort = hostEnd(stubChannel.port1);
    // A port posted by a script in the page (any source but the window) is not taken, nor is a pane's link.
    deliver(stubChannel.port2, { not: "the window" });
    deliver(stubChannel.port2, fakeWindow, "pane");
    await sleep(100);
    check("port: a request made before the port arrives waits (none was sent), and a port from another source or link is not taken", seen.length === waiting && stubHost.specs.length === 0);
    attachWindow(stubHostPort, stubHost);
    deliver(stubChannel.port2);
    const got = await Promise.race([early, sleep(3000).then(() => null)]);
    check("port: the waiting request is sent when the port arrives and is answered", got !== null && got.c === "é✓", show(got));

    const onStub: Target = { name: "stub", base: stub.tcp, daemonFetch };
    await compareText(onStub);
    await compareBinary(onStub);
    await compareStubStatuses(onStub);
    await compareRequests(onStub);
    await checkAborts(onStub);
    await checkRefusals();
    // A new window link replaces the stub's: what follows reaches the daemon.
    const daemonHost = recording(daemonSocket);
    hosts.push(daemonHost);
    const daemonChannel = new MessageChannel();
    attachWindow(hostEnd(daemonChannel.port1), daemonHost);
    deliver(daemonChannel.port2);
    await compareDaemon({ name: "daemon", base: BASE_URL, daemonFetch });
    await checkFailure();
    await checkOutsideElectron(daemonFetch);
  } finally {
    for (const host of hosts) host.destroy();
    await stub.stop();
    await server.stop();
  }
  console.log(failures === 0 ? "daemon_fetch_parity: ok" : `daemon_fetch_parity: ${failures} check(s) FAILED`);
  return failures === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((err: unknown) => {
  console.error(`daemon_fetch_parity: FAIL (no verdict) — ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exit(2);
});
