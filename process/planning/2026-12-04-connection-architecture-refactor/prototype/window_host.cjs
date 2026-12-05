// Throwaway prototype (card 661). A window host: a utility process, one per window. It holds a window's
// pane ports and serves the pane's requests and record streams to the daemon with Node `http` over the
// daemon's Unix socket. Nothing here is the app's code.
"use strict";

const http = require("node:http");

const SOCK = process.env.PROTO_SOCK;
const SLOW = process.env.PROTO_SLOW_SOCK;

class DeadlineExceeded extends Error {
  constructor(ms) { super(`deadline ${ms} ms`); this.name = "DeadlineExceeded"; this.deadlineMs = ms; }
}
class Cancelled extends Error {
  constructor(why) { super(`cancelled: ${why}`); this.name = "Cancelled"; this.why = why; }
}

// One agent for the host. maxSockets is left at its default (Infinity), so the host adds no cap.
const agent = new http.Agent({ keepAlive: true });

const sockFor = (via) => (via === "slow" ? SLOW : SOCK);

// Host-wide settings the prototype changes between runs: `retry` repeats a connect the daemon's full listen queue refused
// (ECONNREFUSED), inside the request's deadline; `paceMs` spaces the starts of connections (0: none).
const config = { retry: false, paceMs: 0 };
let nextStart = 0;
/** Runs `fn` now, or at the next free start slot when pacing is on. */
function paced(fn) {
  if (!config.paceMs) { fn(); return; }
  const at = Math.max(Date.now(), nextStart);
  nextStart = at + config.paceMs;
  const wait = at - Date.now();
  if (wait <= 0) fn(); else setTimeout(fn, wait);
}
const now = () => Date.now();

function attachPane(port, pane) {
  const ops = new Map(); // id -> AbortController
  const post = (msg) => { try { port.postMessage(msg); } catch { /* port closed */ } };

  port.on("close", () => {
    for (const ac of ops.values()) ac.abort(new Cancelled("pane port closed"));
    ops.clear();
  });
  port.on("message", (ev) => {
    const m = ev.data;
    switch (m.op) {
      case "ping": post({ ev: "pong", id: m.id, t: m.t, hostAt: now(), pid: process.pid }); break;
      case "stream": openStream(post, ops, m); break;
      case "request": doRequest(post, ops, m); break;
      case "cancel": { const ac = ops.get(m.id); if (ac) ac.abort(new Cancelled(m.why || "caller")); break; }
      case "probe": runProbe(post, m); break;
      case "config": Object.assign(config, m.config); nextStart = 0; post({ ev: "configured", id: m.id, config }); break;
      case "agent-state": post({ ev: "agent-state", id: m.id, sockets: Object.fromEntries(Object.entries(agent.sockets).map(([k, v]) => [k, v.length])), requests: Object.fromEntries(Object.entries(agent.requests).map(([k, v]) => [k, v.length])), freeSockets: Object.fromEntries(Object.entries(agent.freeSockets).map(([k, v]) => [k, v.length])), maxSockets: agent.maxSockets, maxTotalSockets: agent.maxTotalSockets }); break;
      default: post({ ev: "failed", id: m.id, code: "UNKNOWN_OP" });
    }
  });
  port.start();
  process.parentPort.postMessage({ type: "pane-attached", pane, pid: process.pid });
}

/** The typed result of an aborted or failed request, from the request's own error and its signal's reason. */
function classify(err, ac, deadlineMs) {
  const reason = ac.signal.reason;
  if (reason instanceof DeadlineExceeded) return { ev: "timeout", deadlineMs, errName: err.name, errCode: err.code, causeName: err.cause && err.cause.name };
  if (reason instanceof Cancelled) return { ev: "cancelled", why: reason.why, errName: err.name, errCode: err.code, causeName: err.cause && err.cause.name };
  return { ev: "failed", code: err.code || err.name, message: err.message };
}

function doRequest(post, ops, m) {
  const t0 = performance.now();
  const ac = new AbortController();
  ops.set(m.id, ac);
  let timer = null;
  if (m.deadlineMs) timer = setTimeout(() => ac.abort(new DeadlineExceeded(m.deadlineMs)), m.deadlineMs);
  let attempts = 0;
  let refused = 0;
  const finish = (msg) => { if (timer) clearTimeout(timer); ops.delete(m.id); post({ id: m.id, hostMs: performance.now() - t0, attempts, refused, ...msg }); };
  const attempt = () => {
    attempts += 1;
    const req = http.request({
      socketPath: sockFor(m.via), path: m.path, method: m.method || "GET", agent, signal: ac.signal,
      headers: m.body ? { "Content-Type": "application/json" } : {},
    }, (res) => {
      let bytes = 0;
      res.on("data", (c) => { bytes += c.length; });
      res.on("end", () => finish({ ev: "response", status: res.statusCode, bytes }));
      res.on("error", (err) => finish(classify(err, ac, m.deadlineMs)));
    });
    req.on("error", (err) => {
      // The daemon's listen queue is full: connect(2) on a Unix socket answers ECONNREFUSED. With `retry` the host
      // tries again after a short backoff, inside the request's own deadline.
      if (err.code === "ECONNREFUSED" && !ac.signal.aborted) {
        refused += 1;
        if (config.retry) { setTimeout(() => { if (!ac.signal.aborted) paced(attempt); else finish(classify(err, ac, m.deadlineMs)); }, Math.min(100, 5 * 2 ** Math.min(refused, 5))); return; }
      }
      finish(classify(err, ac, m.deadlineMs));
    });
    req.end(m.body ? JSON.stringify(m.body) : undefined);
  };
  paced(attempt);
}

/** A record stream as EventSource would deliver it to the page: open on the response head, one envelope
 *  per `data:` frame, `close` on the `end` event, `error` when the socket ends without one. */
function openStream(post, ops, m) {
  const ac = new AbortController();
  ops.set(m.id, ac);
  const path = m.route === "session"
    ? `/api/session/${encodeURIComponent(m.key)}/events?since_seq=${m.since}`
    : `/api/records/by-path/events?path=${encodeURIComponent(m.key)}&since_seq=${m.since}`;
  let done = false;
  const t0 = performance.now();
  const finish = (msg) => { if (done) return; done = true; ops.delete(m.id); post({ id: m.id, ...msg }); };
  let refused = 0;
  const attempt = () => {
  const req = http.request({
    socketPath: sockFor(m.via), path, method: "GET", agent, signal: ac.signal,
    headers: { Accept: "text/event-stream", "Cache-Control": "no-cache" },
  }, (res) => {
    if (res.statusCode !== 200) { res.resume(); finish({ ev: "failed", status: res.statusCode }); return; }
    post({ id: m.id, ev: "open", hostMs: performance.now() - t0, hostAt: now() });
    const decoder = new TextDecoder();
    let buf = "";
    let data = [];
    let type = "message";
    const dispatch = () => {
      if (data.length === 0) { type = "message"; return; }
      const text = data.join("\n");
      const kind = type;
      data = []; type = "message";
      if (kind === "end") { finish({ ev: "close" }); res.destroy(); return; }
      if (kind !== "message") return;
      try { post({ id: m.id, ev: "envelope", envelope: JSON.parse(text) }); }
      catch (err) { finish({ ev: "error", reason: `json: ${err.message}` }); res.destroy(); }
    };
    res.on("data", (chunk) => {
      buf += decoder.decode(chunk, { stream: true });
      const lines = buf.split(/\r\n|\n|\r/);
      buf = lines.pop();
      for (const line of lines) {
        if (line === "") dispatch();
        else if (line.startsWith(":")) continue;
        else {
          const at = line.indexOf(":");
          const field = at < 0 ? line : line.slice(0, at);
          const value = at < 0 ? "" : line.slice(at + 1).replace(/^ /, "");
          if (field === "data") data.push(value);
          else if (field === "event") type = value;
        }
      }
    });
    const ended = () => finish({ ev: "error", reason: "socket ended without an end event" });
    res.on("end", ended);
    res.on("close", ended);
    res.on("error", (err) => { if (ac.signal.aborted) return; finish({ ev: "error", reason: err.message }); });
  });
  req.on("error", (err) => {
    if (ac.signal.aborted) { finish({ ev: "cancelled", why: ac.signal.reason && ac.signal.reason.why }); return; }
    if (err.code === "ECONNREFUSED") {
      refused += 1;
      if (config.retry) { setTimeout(() => { if (!ac.signal.aborted) paced(attempt); else finish({ ev: "cancelled", why: ac.signal.reason && ac.signal.reason.why }); }, Math.min(100, 5 * 2 ** Math.min(refused, 5))); return; }
    }
    finish({ ev: "failed", code: err.code || err.name, message: err.message, refused });
  });
  req.end();
  };
  paced(attempt);
}

/** Measurements of the Node `http` behaviours card 660 marked unverified. */
function runProbe(post, m) {
  const reply = (extra) => post({ id: m.id, ev: "probe", kind: m.kind, ...extra });
  if (m.kind === "socketpath") {
    // `path` (with a query) together with `socketPath`, against a real route; and the agent's key for it.
    const opts = { socketPath: SOCK, path: "/api/bundles?probe=1", method: "GET", agent };
    const name = agent.getName(opts);
    const nameTcp = agent.getName({ host: "127.0.0.1", port: 1234, path: "/x" });
    const t0 = performance.now();
    const req = http.request(opts, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        let json = null; try { json = JSON.parse(body); } catch { /* not json */ }
        reply({ status: res.statusCode, contentType: res.headers["content-type"], bytes: body.length, jsonKeys: json && typeof json === "object" ? Object.keys(json).slice(0, 6) : null, reqPath: req.path, reqHost: req.getHeader("host"), agentName: name, agentNameTcp: nameTcp, ms: performance.now() - t0 });
      });
    });
    req.on("error", (err) => reply({ error: err.code || err.message, agentName: name }));
    req.end();
  } else if (m.kind === "abortsignal-timeout") {
    const t0 = performance.now();
    const signal = AbortSignal.timeout(m.ms);
    const req = http.request({ socketPath: SLOW, path: "/api/bundles", agent, signal }, (res) => { res.resume(); res.on("end", () => reply({ completed: true, ms: performance.now() - t0 })); });
    req.on("error", (err) => reply({ ms: performance.now() - t0, errName: err.name, errCode: err.code, errMessage: err.message, causeName: err.cause && err.cause.name, causeMessage: err.cause && err.cause.message, reasonName: signal.reason && signal.reason.name, reasonCode: signal.reason && signal.reason.code, reasonIsDOMException: signal.reason instanceof DOMException, aborted: signal.aborted, reqDestroyed: req.destroyed }));
    req.end();
  } else if (m.kind === "timeout-option") {
    const t0 = performance.now();
    let timeoutAt = null;
    const req = http.request({ socketPath: SLOW, path: "/api/bundles", agent, timeout: m.ms }, (res) => { res.resume(); res.on("end", () => reply({ completed: true, status: res.statusCode, ms: performance.now() - t0, timeoutEventAtMs: timeoutAt, reqDestroyed: req.destroyed })); });
    req.on("timeout", () => { timeoutAt = performance.now() - t0; });
    req.on("error", (err) => reply({ ms: performance.now() - t0, errCode: err.code, timeoutEventAtMs: timeoutAt }));
    req.end();
  } else if (m.kind === "connect-scan") {
    // N requests at once, each on its own socket (no keep-alive reuse), no retry: how many does the daemon's listen queue take.
    const scanAgent = new http.Agent({ keepAlive: false });
    let pending = m.n; const outcome = {}; const t0 = performance.now();
    for (let i = 0; i < m.n; i++) {
      const req = http.request({ socketPath: SOCK, path: "/api/bundles", agent: scanAgent }, (res) => { res.resume(); res.on("end", () => { outcome[res.statusCode] = (outcome[res.statusCode] || 0) + 1; if (--pending === 0) reply({ n: m.n, outcome, ms: performance.now() - t0 }); }); });
      req.on("error", (err) => { outcome[err.code || err.name] = (outcome[err.code || err.name] || 0) + 1; if (--pending === 0) reply({ n: m.n, outcome, ms: performance.now() - t0 }); });
      req.end();
    }
  } else {
    reply({ error: "unknown probe" });
  }
}

process.parentPort.on("message", (e) => {
  const m = e.data;
  if (m && m.type === "pane") attachPane(e.ports[0], m.pane);
});
process.parentPort.postMessage({ type: "ready", pid: process.pid, node: process.versions.node, electron: process.versions.electron, argv0: process.argv[0] });
