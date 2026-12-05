// Throwaway prototype (card 661). Electron main: forks the service host at start and a window host for each of two
// windows, makes a MessageChannelMain per link, posts the ends with webContents.postMessage, drives the scenarios and
// writes what it measured to results.json. The windows use electron/main.ts createWindow's webPreferences.
"use strict";

const { app, BrowserWindow, MessageChannelMain, utilityProcess } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");

const cfg = JSON.parse(fs.readFileSync(process.env.PROTO_CFG, "utf8"));
app.setPath("userData", path.join(cfg.work, "userdata"));

const R = { versions: process.versions, timeline: [], steps: {} };
const log = (k, v) => { R.timeline.push({ t: Date.now(), k, ...v }); if (k === "kill-phase") { try { fs.writeFileSync(path.join(cfg.out, "results.partial.json"), JSON.stringify(R, null, 1)); } catch { /* none */ } } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hostEnv = { ...process.env, PROTO_SOCK: cfg.sock, PROTO_SLOW_SOCK: cfg.slowSock };

app.on("child-process-gone", (_e, details) => log("child-process-gone", { type: details.type, reason: details.reason, exitCode: details.exitCode, serviceName: details.serviceName, name: details.name }));

// The webPreferences of electron/main.ts createWindow (contextIsolation, sandbox, nodeIntegration, webSecurity).
const WEB_PREFERENCES = { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true };

function forkHost(tag) {
  const proc = utilityProcess.fork(path.join(__dirname, "window_host.cjs"), [], { serviceName: `proto-window-host-${tag}`, env: hostEnv });
  const state = { proc, tag, ready: null, exit: null };
  state.ready = new Promise((resolve) => proc.on("message", (m) => { if (m && m.type === "ready") { state.info = m; resolve(m); } }));
  proc.on("exit", (code) => { state.exit = { code, at: Date.now() }; log("host-exit", { tag, code }); });
  proc.on("error", (type, location, report) => log("host-error", { tag, type, location }));
  return state;
}

async function makeWindow(n, loader) {
  const win = new BrowserWindow({ width: 900, height: 600, focusable: false, show: false, backgroundColor: "#212327", webPreferences: WEB_PREFERENCES });
  win.setIgnoreMouseEvents(true);
  win.showInactive();
  win.webContents.on("console-message", (e) => log("page-console", { n, level: e.level, message: e.message }));
  await loader(win);
  return win;
}

function linkPane(win, host, n, pane) {
  const ch = new MessageChannelMain();
  host.proc.postMessage({ type: "pane", pane }, [ch.port1]);
  win.webContents.postMessage("host-port", { link: "pane", window: n, pane }, [ch.port2]);
  log("link-pane", { n, pane, host: host.tag });
}

function linkService(win, service, n) {
  const ch = new MessageChannelMain();
  service.postMessage({ type: "window-link", window: n }, [ch.port1]);
  win.webContents.postMessage("host-port", { link: "service", window: n }, [ch.port2]);
}

const call = (win, fn, arg) => win.webContents.executeJavaScript(`window.__proto.${fn}(${JSON.stringify(arg === undefined ? null : arg)})`, true);

function tcp(method, p, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({ host: "127.0.0.1", port: cfg.port, path: p, method, headers: payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {} }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end(payload || undefined);
  });
}

const setConfig = (wins, c) => Promise.all(Object.values(wins).map((w) => call(w, "configHost", c)));
const canonJson = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
/** Event-level differences between an observed stream and the committed capture (651's). */
function diffStream(want, got) {
  let diff = Math.abs(want.length - got.length);
  let first = null;
  for (let i = 0; i < Math.min(want.length, got.length); i++) if (canonJson(want[i]) !== canonJson(got[i])) { diff += 1; if (!first) first = { index: i, want: want[i].event, got: got[i].event }; }
  return { want: want.length, got: got.length, differing: diff, first, lastEvent: got.length ? got[got.length - 1].event : null };
}
const committed = (name) => JSON.parse(fs.readFileSync(path.join(cfg.fixtures, `${name}.json`), "utf8")).streams;
const pctl = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const stats = (xs) => ({ n: xs.length, min: Math.min(...xs), median: pctl(xs, 50), p95: pctl(xs, 95), max: Math.max(...xs) });

async function step(name, fn) {
  const t0 = Date.now();
  try { R.steps[name] = await fn(); }
  catch (err) { R.steps[name] = { error: String(err && err.stack || err) }; }
  log("step", { name, ms: Date.now() - t0 });
  fs.writeFileSync(path.join(cfg.out, "results.partial.json"), JSON.stringify(R, null, 1));
}

async function main() {
  await app.whenReady();
  const service = utilityProcess.fork(path.join(__dirname, "service_host.cjs"), [], { serviceName: "proto-service-host", env: hostEnv });
  const serviceReady = new Promise((resolve) => service.on("message", (m) => { if (m && m.type === "ready") resolve(m); }));
  service.on("exit", (code) => log("service-exit", { code }));
  R.serviceInfo = await serviceReady;

  const hosts = { 1: forkHost("w1"), 2: forkHost("w2") };
  await Promise.all([hosts[1].ready, hosts[2].ready]);
  R.hostInfo = { 1: hosts[1].info, 2: hosts[2].info };
  const wins = {};
  const fileLoader = (win) => win.loadFile(path.join(__dirname, "page.html"));
  wins[1] = await makeWindow(1, fileLoader);
  wins[2] = await makeWindow(2, fileLoader);
  for (const n of [1, 2]) { linkPane(wins[n], hosts[n], n, 1); linkService(wins[n], service, n); }

  await step("ready", async () => {
    const out = {};
    for (const n of [1, 2]) out[`w${n}`] = await call(wins[n], "waitReady");
    out.pids = { main: process.pid, service: R.serviceInfo.pid, host1: hosts[1].info.pid, host2: hosts[2].info.pid };
    return out;
  });

  await step("ping", async () => {
    const out = {};
    for (const n of [1, 2]) { const r = await call(wins[n], "ping", 200); out[`w${n}`] = { hostRtt: stats(r.hostRtt), svcRtt: stats(r.svcRtt), hostPid: r.hostPid, svcPid: r.svcPid }; }
    out.liveness = await call(wins[1], "liveness");
    return out;
  });

  // ── envelopes: every committed record's two streams, in both windows at once ──────────────────────
  const observeBoth = async (label) => {
    const streams = [];
    for (const rec of cfg.records) {
      streams.push({ name: `${rec.name}/session`, route: "session", key: rec.session_id, since: -1 });
      streams.push({ name: `${rec.name}/by_path`, route: "by_path", key: rec.record_root, since: -1 });
    }
    const t0 = Date.now();
    const both = await Promise.all([1, 2].map((n) => call(wins[n], "observe", { streams, timeoutMs: 30000 })));
    const out = { ms: Date.now() - t0, windows: {} };
    both.forEach((obs, i) => {
      const n = i + 1;
      fs.writeFileSync(path.join(cfg.out, `obs-${label}-w${n}.json`), JSON.stringify(obs));
      out.windows[`w${n}`] = {};
      for (const rec of cfg.records) for (const kind of ["session", "by_path"]) out.windows[`w${n}`][`${rec.name}/${kind}`] = diffStream(committed(rec.name)[kind], obs[`${rec.name}/${kind}`]);
    });
    return out;
  };
  await step("envelopesRaw", async () => { await setConfig(wins, { retry: false, paceMs: 0 }); return observeBoth("raw"); });
  await step("envelopes", async () => {
    await setConfig(wins, { retry: true, paceMs: 2 });
    const out = await observeBoth("final");
    for (const n of [1, 2]) fs.copyFileSync(path.join(cfg.out, `obs-final-w${n}.json`), path.join(cfg.out, `obs-w${n}.json`));
    return out;
  });

  // ── the burst: 50 short requests per window with six streams open in that window ──────────────────
  await step("burst", async () => {
    const held = [];
    for (let i = 0; i < 6; i++) { const rec = cfg.records[i % cfg.records.length]; held.push({ route: "session", key: rec.session_id, since: rec.final_seq }); }
    const paths = cfg.burstPaths;
    const summarize = (b) => ({
      heldOpenedCount: b.heldOpenedMs.length, heldOpenedMs: b.heldOpenedMs.map((x) => Math.round(x)), heldStillOpenAfterBurst: b.heldStillOpenAfterBurst, heldEnvelopes: b.heldEnvelopes,
      totalMs: b.totalMs, outcomes: b.results.reduce((acc, r) => { const k = `${r.outcome}:${r.status ?? r.code}`; acc[k] = (acc[k] || 0) + 1; return acc; }, {}),
      refusedAttempts: b.results.reduce((acc, r) => acc + (r.refused || 0), 0), attemptsMax: Math.max(...b.results.map((r) => r.attempts || 1)),
      roundTrip: stats(b.results.map((r) => r.ms)), hostTime: stats(b.results.map((r) => r.hostMs)),
      requestTimesMs: b.results.map((r) => ({ i: r.i, path: r.path.replace(/\/api\/session\/s_[0-9a-f]+/, "/api/session/<id>"), ms: Math.round(r.ms * 10) / 10, hostMs: Math.round(r.hostMs * 10) / 10, outcome: r.outcome, status: r.status, code: r.code, attempts: r.attempts, refused: r.refused })),
      agentBefore: b.agentBefore, agentAfter: b.agentAfter,
    });
    const out = {};
    const MODES = { raw: { retry: false, paceMs: 0 }, retry: { retry: true, paceMs: 0 }, paced2: { retry: false, paceMs: 2 }, paced2_retry: { retry: true, paceMs: 2 } };
    for (const [mode, conf] of Object.entries(MODES)) {
      await setConfig(wins, conf);
      const run = (n) => call(wins[n], "burst", { held, count: 50, paths });
      const both = await Promise.all([run(1), run(2)]);
      out[`${mode}_concurrent`] = { w1: summarize(both[0]), w2: summarize(both[1]) };
      out[`${mode}_alone`] = { w1: summarize(await run(1)) };
      out[`${mode}_noStreams`] = { w1: summarize(await call(wins[1], "burst", { held: [], count: 50, paths })) };
    }
    await setConfig(wins, MODES.raw);
    out.connectScan = {};
    for (const n of [5, 10, 20, 30, 40, 50, 100]) out.connectScan[n] = (await call(wins[1], "probe", { kind: "connect-scan", n })).outcome;
    await setConfig(wins, { retry: true, paceMs: 2 });
    return out;
  });

  // ── the deadline, and the unverified Node http behaviours ─────────────────────────────────────────
  await step("deadline", async () => {
    const out = {};
    out.typedTimeout = [];
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      const r = await call(wins[1], "request", { path: "/api/bundles", via: "slow", deadlineMs: 100 });
      out.typedTimeout.push({ ...r, wallMs: Date.now() - t0 });
    }
    out.noDeadlineControl = await call(wins[1], "request", { path: "/api/bundles", via: "slow", deadlineMs: 10000 });
    out.cancelAt50ms = await call(wins[1], "cancelTest", { path: "/api/bundles", via: "slow", afterMs: 50 });
    out.healthyWithDeadline = await call(wins[1], "request", { path: "/api/bundles", deadlineMs: 100 });
    out.abortSignalTimeout = await call(wins[1], "probe", { kind: "abortsignal-timeout", ms: 100 });
    out.timeoutOption = await call(wins[1], "probe", { kind: "timeout-option", ms: 100 });
    out.socketPath = await call(wins[1], "probe", { kind: "socketpath" });
    return out;
  });

  // ── kill one window host mid-stream ──────────────────────────────────────────────────────────────
  const killScenario = async (killer, label) => {
    const out = {};
    log("kill-phase", { phase: "start" });
    await Promise.all([1, 2].map((n) => call(wins[n], "liveReset")));
    const ws = path.join(cfg.work, "live-ws");
    fs.mkdirSync(ws, { recursive: true });
    const script = [["bash", ["i=0; while [ $i -lt 80 ]; do echo line $i; i=$((i+1)); sleep 0.1; done"]]];
    const made = await tcp("POST", "/api/session", { driver: "deterministic", name: `proto661-live-${label}`, workspace: ws, make_repository: false, driver_params: { script } });
    if (made.status !== 200 && made.status !== 201) throw new Error(`POST /api/session ${made.status} ${made.body}`);
    const sid = JSON.parse(made.body).session_id;
    log("kill-phase", { phase: "session created" });
    out.sessionId = sid;
    out.liveStart = await Promise.all([1, 2].map((n) => call(wins[n], "liveStart", { key: sid, since: -1 })));
    log("kill-phase", { phase: "streams open" });
    tcp("POST", `/api/session/${sid}/turn`, { text: "run the script" }).then((r) => { out.turnStatus = r.status; });
    // wait for window 1 to have received 30 envelopes, then kill its host
    let st1;
    const deadline = Date.now() + 20000;
    do { await sleep(25); st1 = await call(wins[1], "liveStatus"); } while (st1.count < 30 && Date.now() < deadline);
    log("kill-phase", { phase: "30 envelopes seen" });
    out.beforeKill = { w1: st1, w2: await call(wins[2], "liveStatus") };
    const gen = st1.paneGeneration;
    const tKill = Date.now();
    out.killReturned = killer();
    log("kill-phase", { phase: "killed" });
    out.tKill = tKill;
    // sample both windows for 1.5 s
    const samples = [];
    for (let i = 0; i < 30; i++) {
      await sleep(50);
      const [a, b] = await Promise.all([call(wins[1], "liveStatus"), call(wins[2], "liveStatus")]);
      samples.push({ dt: Date.now() - tKill, w1: { count: a.count, lastAt: a.lastAt && a.lastAt - tKill, lastPong: a.lastPong && a.lastPong - tKill, close: a.closeEvents.map((c) => c.at - tKill) }, w2: { count: b.count, lastAt: b.lastAt && b.lastAt - tKill, ended: b.ended && b.ended - tKill } });
    }
    out.samples = samples;
    log("kill-phase", { phase: "sampled" });
    log("kill-phase", { phase: "before service ping" });
    out.hostExit = hosts[1].exit && { code: hosts[1].exit.code, afterKillMs: hosts[1].exit.at - tKill };
    out.service = { ping: await call(wins[1], "pingService", 3), liveness: await call(wins[1], "liveness") };
    log("kill-phase", { phase: "service pinged" });
    // restart that window's host, a new pane port, resume from the last seq received
    const tRestart = Date.now();
    hosts[1] = forkHost("w1b");
    await hosts[1].ready;
    out.restart = { hostReadyMs: Date.now() - tRestart };
    log("kill-phase", { phase: "new host ready" });
    const lastSeq = (await call(wins[1], "liveStatus")).lastSeq;
    linkPane(wins[1], hosts[1], 1, 1);
    await call(wins[1], "liveWaitNewPane", gen);
    log("kill-phase", { phase: "new pane port in window 1" });
    const resumed = await call(wins[1], "liveStart", { key: sid, since: lastSeq });
    out.restart.resumeSince = lastSeq;
    out.restart.streamOpenMs = Date.now() - tRestart;
    out.restart.resumed = resumed;
    // the script is 80 lines at 100 ms; once window 2 sees no new envelope for 2 s the turn is over: end the session so the record finalises
    let lastCount = -1, still = 0;
    const quietBy = Date.now() + 40000;
    while (still < 20 && Date.now() < quietBy) { await sleep(100); const c = (await call(wins[2], "liveStatus")).count; if (c === lastCount) still += 1; else { still = 0; lastCount = c; } }
    log("kill-phase", { phase: "quiet; ending session" });
    out.endRequest = await tcp("POST", `/api/session/${sid}/end`, { reason: "proto661_done" }).then((r) => r.status);
    // wait for both streams to end
    const end = Date.now() + 40000;
    let a, b;
    do { await sleep(100); a = await call(wins[1], "liveStatus"); b = await call(wins[2], "liveStatus"); } while ((!a.ended || !b.ended) && Date.now() < end);
    const d1 = await call(wins[1], "liveDump");
    const d2 = await call(wins[2], "liveDump");
    await call(wins[1], "liveStop"); await call(wins[2], "liveStop");
    const canon = (e) => JSON.stringify(e, Object.keys(e).sort());
    const seqs = (d) => d.envs.map((e) => e.seq);
    out.final = {
      w1: { count: d1.envs.length, ended: !!d1.ended, events: d1.events, closeEvents: d1.closeEvents.map((c) => c.at - tKill), generations: d1.generations },
      w2: { count: d2.envs.length, ended: !!d2.ended, events: d2.events },
      w1SeqsContiguous: seqs(d1).every((s, i, arr) => i === 0 || s === arr[i - 1] + 1),
      w1Duplicates: seqs(d1).length - new Set(seqs(d1)).size,
      w2SeqsContiguous: seqs(d2).every((s, i, arr) => i === 0 || s === arr[i - 1] + 1),
      sameEnvelopes: d1.envs.length === d2.envs.length && d1.envs.every((e, i) => canon(e) === canon(d2.envs[i])) && JSON.stringify(d1.envs) === JSON.stringify(d2.envs),
      firstSeq: seqs(d2)[0], lastSeq: seqs(d2)[seqs(d2).length - 1],
    };
    // gaps between consecutive envelopes in window 2 around the kill, and the longest anywhere after the backlog
    const t2 = d2.times; const gaps = t2.slice(1).map((t, i) => ({ at: t2[i] - tKill, gap: t - t2[i] }));
    out.final.w2MaxGapMs = Math.max(...gaps.filter((g) => g.at > -1000).map((g) => g.gap));
    out.final.w2GapsWithin1sOfKill = gaps.filter((g) => g.at > -300 && g.at < 1500).map((g) => g.gap);
    const t1 = d1.times; const tail1 = t1.filter((t) => t > tKill);
    out.final.w1FirstEnvelopeAfterKillMs = tail1.length ? tail1[0] - tKill : null;
    out.final.w1LastEnvelopeBeforeKillMs = t1.filter((t) => t <= tKill).slice(-1)[0] - tKill;
    out.final.w1GapAcrossKillMs = out.final.w1FirstEnvelopeAfterKillMs - out.final.w1LastEnvelopeBeforeKillMs;
    out.daemonAfter = await tcp("GET", "/api/bundles");
    out.daemonAfter.body = out.daemonAfter.body.slice(0, 60);
    return out;
  };
  await step("kill", () => killScenario(() => hosts[1].proc.kill(), "sigterm"));
  await step("killSigkill", () => killScenario(() => { process.kill(hosts[1].proc.pid, "SIGKILL"); return true; }, "sigkill"));

  // ── the same port handoff to a page served over http, as today's page is ─────────────────────────
  await step("httpPage", async () => {
    const dir = __dirname;
    const srv = http.createServer((req, res) => {
      const file = req.url === "/" ? "page.html" : req.url.slice(1);
      const types = { "page.html": "text/html", "page.js": "text/javascript" };
      if (!types[file]) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "Content-Type": types[file], "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'none'" });
      res.end(fs.readFileSync(path.join(dir, file)));
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const port = srv.address().port;
    const host = forkHost("w3");
    await host.ready;
    const win = await makeWindow(3, (w) => w.loadURL(`http://127.0.0.1:${port}/`));
    linkPane(win, host, 3, 1); linkService(win, service, 3);
    const ready = await call(win, "waitReady");
    const ping = await call(win, "ping", 5);
    const req = await call(win, "request", { path: "/api/bundles", deadlineMs: 5000 });
    win.destroy(); host.proc.kill(); srv.close();
    return { ready, ping: { hostPid: ping.hostPid, svcPid: ping.svcPid }, request: { ev: req.ev, status: req.status, bytes: req.bytes } };
  });

  R.endedAt = Date.now();
  fs.writeFileSync(path.join(cfg.out, "results.json"), JSON.stringify(R, null, 1));
  for (const n of [1, 2]) { try { wins[n].destroy(); } catch { /* gone */ } }
  try { hosts[1].proc.kill(); hosts[2].proc.kill(); service.kill(); } catch { /* gone */ }
  await sleep(300);
  app.exit(0);
}

main().catch((err) => {
  R.fatal = String(err && err.stack || err);
  try { fs.writeFileSync(path.join(cfg.out, "results.json"), JSON.stringify(R, null, 1)); } catch { /* none */ }
  console.error(err);
  app.exit(2);
});
