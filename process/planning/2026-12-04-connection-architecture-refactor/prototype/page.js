// Throwaway prototype (card 661). The window's page: it opens no connection; it speaks to its window host and to the
// service host only through the MessagePorts the preload hands it. main drives it by calling window.__proto.<fn>.
"use strict";

(() => {
  const S = {
    pane: null, svc: null, paneGeneration: 0,
    meta: [], handlers: new Map(), seq: 0, live: null,
  };
  const now = () => Date.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function onPaneMessage(ev) {
    const m = ev.data;
    const h = S.handlers.get(m.id);
    if (h) h(m);
  }

  window.addEventListener("message", (ev) => {
    const d = ev.data;
    if (!d || !d.hostPort) return;
    const port = ev.ports[0];
    S.meta.push({
      link: d.hostPort.link, window: d.hostPort.window,
      portIsMessagePort: port instanceof MessagePort, portCount: ev.ports.length,
      origin: ev.origin, sourceIsWindow: ev.source === window, at: now(),
    });
    if (d.hostPort.link === "pane") {
      S.pane = port; S.paneGeneration += 1;
      port.onmessage = onPaneMessage;
      if (S.live) port.addEventListener("close", () => { if (S.live) S.live.closeEvents.push({ gen: S.paneGeneration, at: now() }); });
    } else if (d.hostPort.link === "service") {
      S.svc = port; port.onmessage = onPaneMessage;
    }
  });

  const nextId = (p) => `${p}${++S.seq}`;
  const send = (m, port = S.pane) => port.postMessage(m);

  /** One request through a port; resolves on the first terminal reply. */
  function rpc(m, port = S.pane, terminal = ["response", "timeout", "cancelled", "failed", "pong", "probe", "agent-state", "liveness", "configured"]) {
    const id = nextId("r");
    const t0 = performance.now();
    return new Promise((resolve) => {
      S.handlers.set(id, (r) => {
        if (!terminal.includes(r.ev)) return;
        S.handlers.delete(id);
        resolve({ ...r, roundTripMs: performance.now() - t0 });
      });
      send({ ...m, id }, port);
    });
  }

  async function waitReady() {
    for (let i = 0; i < 400 && !(S.pane && S.svc); i++) await sleep(25);
    if (!(S.pane && S.svc)) throw new Error("ports did not arrive");
    // the page's own CSP: a fetch from the page is refused
    const fetchResult = await fetch("http://127.0.0.1:1/").then(() => "allowed", (e) => `refused: ${e.name}: ${e.message}`);
    let paneCloseEventSupported = "onclose" in S.pane;
    return { meta: S.meta, fetchResult, href: location.href, paneCloseEventSupported, nativeBridge: typeof window.native, hasProcess: typeof process };
  }

  async function ping(n) {
    const host = [], svc = [];
    for (let i = 0; i < n; i++) {
      host.push((await rpc({ op: "ping", t: now() })).roundTripMs);
      svc.push((await rpc({ op: "ping", t: now() }, S.svc)).roundTripMs);
    }
    return { hostRtt: host, svcRtt: svc, hostPid: (await rpc({ op: "ping", t: now() })).pid, svcPid: (await rpc({ op: "ping", t: now() }, S.svc)).pid };
  }

  async function pingService(n) { const rtt = []; for (let i = 0; i < n; i++) rtt.push((await rpc({ op: "ping", t: now() }, S.svc)).roundTripMs); return rtt; }

  async function liveness() { return rpc({ op: "liveness" }, S.svc); }

  /** Opens one stream; the callbacks see every reply for it. Returns a controller. */
  function openStream(spec, onEvent) {
    const id = nextId("s");
    S.handlers.set(id, (r) => {
      onEvent(r);
      if (["close", "error", "failed", "cancelled"].includes(r.ev)) S.handlers.delete(id);
    });
    send({ op: "stream", id, route: spec.route, key: spec.key, since: spec.since, via: spec.via });
    return { id, cancel: () => send({ op: "cancel", id, why: "caller" }) };
  }

  /** Opens every stream at once and resolves when each has ended; the events are what the pane's client hands its handlers. */
  async function observe({ streams, timeoutMs }) {
    const out = {};
    await Promise.all(streams.map((spec) => new Promise((resolve) => {
      const events = out[spec.name] = [];
      const timer = setTimeout(() => { events.push({ event: "timeout" }); resolve(); }, timeoutMs || 30000);
      openStream(spec, (r) => {
        if (r.ev === "open") events.push({ event: "open" });
        else if (r.ev === "envelope") events.push({ event: "envelope", envelope: r.envelope });
        else { events.push({ event: r.ev }); clearTimeout(timer); resolve(); }
      });
    })));
    return out;
  }

  /** `held` streams open and stay open; then `count` short requests are sent at once and each one's time is taken. */
  async function burst({ held, count, paths, retry }) {
    const opened = [];
    const heldEvents = [];
    const controllers = [];
    const tOpen = performance.now();
    await Promise.all(held.map((spec, i) => new Promise((resolve) => {
      heldEvents[i] = { envelopes: 0, ev: [] };
      controllers.push(openStream(spec, (r) => {
        if (r.ev === "open") { opened.push(performance.now() - tOpen); resolve(); }
        else if (r.ev === "envelope") heldEvents[i].envelopes += 1;
        else { heldEvents[i].ev.push(r.ev); resolve(); }
      }));
    })));
    const state0 = await rpc({ op: "agent-state" });
    const tStart = performance.now();
    const results = await Promise.all(Array.from({ length: count }, (_, i) => {
      const path = paths[i % paths.length];
      const sentAt = performance.now() - tStart;
      return rpc({ op: "request", path, deadlineMs: 20000, retry }).then((r) => ({ i, path, sentAt, doneAt: performance.now() - tStart, ms: r.roundTripMs, hostMs: r.hostMs, outcome: r.ev, status: r.status, bytes: r.bytes, code: r.code, message: r.message, attempts: r.attempts, refused: r.refused }));
    }));
    const tEnd = performance.now() - tStart;
    const state1 = await rpc({ op: "agent-state" });
    const stillOpen = heldEvents.map((h) => h.ev.length === 0);
    controllers.forEach((c) => c.cancel());
    await sleep(100);
    return { heldOpenedMs: opened, heldStillOpenAfterBurst: stillOpen, heldEnvelopes: heldEvents.map((h) => h.envelopes), totalMs: tEnd, results, agentBefore: state0, agentAfter: state1 };
  }

  async function configHost(c) { return rpc({ op: "config", config: c }); }
  async function request(m) { return rpc({ op: "request", ...m }); }
  async function probe(m) { return rpc({ op: "probe", ...m }); }

  /** A cancel sent `afterMs` after the request. */
  async function cancelTest({ path, via, afterMs }) {
    const id = nextId("r");
    const t0 = performance.now();
    const done = new Promise((resolve) => S.handlers.set(id, (r) => { if (["response", "timeout", "cancelled", "failed"].includes(r.ev)) { S.handlers.delete(id); resolve({ ...r, roundTripMs: performance.now() - t0 }); } }));
    send({ op: "request", id, path, via, deadlineMs: 20000 });
    await sleep(afterMs);
    send({ op: "cancel", id, why: "pane closed" });
    return done;
  }

  // ── live stream for the kill test ───────────────────────────────────────────────────────────────
  function liveStart({ key, since }) {
    S.live = S.live || { envs: [], times: [], events: [], closeEvents: [], pongs: [], ended: null, generations: [], hb: null };
    const live = S.live;
    live.generations.push({ gen: S.paneGeneration, since, startedAt: now() });
    if (!live.hb) {
      live.hb = setInterval(() => { try { const id = nextId("h"); S.handlers.set(id, (r) => { S.handlers.delete(id); live.pongs.push(now()); }); send({ op: "ping", id, t: now() }); } catch { /* port gone */ } }, 50);
    }
    if (S.pane && !S.pane.__closeHooked) { S.pane.__closeHooked = true; S.pane.addEventListener("close", () => live.closeEvents.push({ gen: S.paneGeneration, at: now() })); }
    return new Promise((resolve) => {
      let opened = false;
      openStream({ route: "session", key, since }, (r) => {
        const t = now();
        if (r.ev === "open") { live.events.push({ ev: "open", t }); if (!opened) { opened = true; resolve({ opened: true }); } }
        else if (r.ev === "envelope") { live.envs.push(r.envelope); live.times.push(t); }
        else { live.events.push({ ev: r.ev, t, why: r.why, reason: r.reason }); if (r.ev === "close") live.ended = t; if (!opened) resolve({ opened: false, ev: r.ev }); }
      });
    });
  }
  function liveStatus() {
    const l = S.live;
    if (!l) return null;
    return { count: l.envs.length, lastSeq: l.envs.length ? l.envs[l.envs.length - 1].seq : -1, lastAt: l.times.length ? l.times[l.times.length - 1] : null, lastPong: l.pongs.length ? l.pongs[l.pongs.length - 1] : null, ended: l.ended, closeEvents: l.closeEvents, paneGeneration: S.paneGeneration };
  }
  function liveDump() {
    const l = S.live;
    return { envs: l.envs, times: l.times, events: l.events, closeEvents: l.closeEvents, pongs: l.pongs, ended: l.ended, generations: l.generations };
  }
  async function liveWaitNewPane(prevGeneration) {
    for (let i = 0; i < 400 && S.paneGeneration === prevGeneration; i++) await sleep(25);
    return S.paneGeneration;
  }
  function liveReset() { if (S.live && S.live.hb) clearInterval(S.live.hb); S.live = null; return true; }
  function liveStop() { if (S.live && S.live.hb) clearInterval(S.live.hb); if (S.live) S.live.hb = null; }

  window.__proto = { liveReset, pingService, configHost, waitReady, ping, liveness, observe, burst, request, probe, cancelTest, liveStart, liveStatus, liveDump, liveWaitNewPane, liveStop, state: () => ({ generation: S.paneGeneration }) };
})();
