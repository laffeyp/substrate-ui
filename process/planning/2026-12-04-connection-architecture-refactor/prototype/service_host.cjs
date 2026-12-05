// Throwaway prototype (card 661). The service host: one utility process for the app. Here it holds one link per
// window and answers a ping and a liveness probe (GET / on the daemon's Unix socket, as pollHealth asks over TCP).
"use strict";

const http = require("node:http");

const SOCK = process.env.PROTO_SOCK;

process.parentPort.on("message", (e) => {
  const m = e.data;
  if (!m || m.type !== "window-link") return;
  const port = e.ports[0];
  const post = (msg) => { try { port.postMessage(msg); } catch { /* closed */ } };
  port.on("message", (ev) => {
    const q = ev.data;
    if (q.op === "ping") post({ ev: "pong", id: q.id, t: q.t, hostAt: Date.now(), pid: process.pid });
    else if (q.op === "liveness") {
      const t0 = performance.now();
      const req = http.get({ socketPath: SOCK, path: "/" }, (res) => {
        res.resume();
        res.on("end", () => post({ ev: "liveness", id: q.id, status: res.statusCode, ms: performance.now() - t0 }));
      });
      req.on("error", (err) => post({ ev: "liveness", id: q.id, error: err.code || err.message }));
    }
  });
  port.start();
  process.parentPort.postMessage({ type: "link-attached", window: m.window });
});
process.parentPort.postMessage({ type: "ready", pid: process.pid });
