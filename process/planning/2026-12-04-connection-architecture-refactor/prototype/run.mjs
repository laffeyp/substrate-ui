// Throwaway prototype (card 661). Driver: installs 651's committed records into a fresh state root, starts the
// dev daemon from server.py on it (the Unix socket at <state>/daemon.sock), puts a delaying relay in front of the
// socket (the "slow route"), runs the prototype's Electron main, and writes each window's streams in 651's capture
// format under prototype/captures/w<N>/ for `golden_master.ts --compare --dir`.
//
//   node run.mjs <work-dir>            full run
//   node run.mjs <work-dir> --probe    start the daemon and time candidate routes over the socket, then stop it
//
// It stops only the process groups it started. It reads nothing from ~/.substrate*.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../../..");
const KERNEL = resolve(REPO, "../substrate");
const FIXTURES = join(REPO, "harness/fixtures/golden_master");
const WORK = resolve(process.argv[2] || "");
if (!process.argv[2]) throw new Error("usage: node run.mjs <work-dir> [--probe]");
const PROBE = process.argv.includes("--probe");
const SLOW_MS = 1500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once("error", rej); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });

rmSync(WORK, { recursive: true, force: true });
const HOME = join(WORK, "h");
const OUT = join(WORK, "out");
mkdirSync(HOME, { recursive: true });
mkdirSync(OUT, { recursive: true });
const SOCK = join(HOME, "daemon.sock");
const SLOW = join(WORK, "slow.sock");
if (SOCK.length > 100) throw new Error(`socket path too long (${SOCK.length}): ${SOCK}`);

// ── records, installed as golden_master.ts installRecords does ─────────────────────────────────────
const records = [];
for (const name of readdirSync(join(FIXTURES, "records")).sort()) {
  const src = join(FIXTURES, "records", name);
  const manifest = JSON.parse(readFileSync(join(src, "session.json"), "utf8").split("$HOME").join(HOME));
  const target = join(HOME, "sessions", manifest.session_id);
  mkdirSync(manifest.workspace, { recursive: true });
  cpSync(join(src, "record"), join(target, "record"), { recursive: true });
  writeFileSync(join(target, "manifest.json"), JSON.stringify(manifest, null, 2));
  const capture = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8"));
  const envs = capture.streams.session.filter((e) => e.event === "envelope");
  records.push({ name, session_id: manifest.session_id, record_root: manifest.record_root, final_seq: envs[envs.length - 1].envelope.seq });
}

// ── daemon ────────────────────────────────────────────────────────────────────────────────────────
const port = await freePort();
const env = { ...process.env, SUBSTRATE_HOME: HOME, PYTHONUNBUFFERED: "1", PYTHONDONTWRITEBYTECODE: "1" };
for (const k of ["SUBSTRATE_TRACE_DIR", "SUBSTRATE_BOOT_ID", "SUBSTRATE_PARENT_PID", "SUBSTRATE_DAEMON_SOCK"]) delete env[k];
const daemonLog = join(OUT, "daemon.log");
const logFd = (await import("node:fs")).openSync(daemonLog, "a");
const daemon = spawn("uv", ["run", "python", join(REPO, "server.py"), "--port", String(port)], { cwd: KERNEL, detached: true, stdio: ["ignore", logFd, logFd], env });
const stopGroup = (child, sig = "SIGTERM") => { try { process.kill(-child.pid, sig); } catch { try { child.kill(sig); } catch { /* gone */ } } };
let electron = null;
const cleanup = async () => {
  if (electron) stopGroup(electron);
  stopGroup(daemon);
  await sleep(1500);
  stopGroup(daemon, "SIGKILL");
};
process.on("SIGINT", () => { cleanup().then(() => process.exit(130)); });

const get = (p) => new Promise((res, rej) => { http.get({ host: "127.0.0.1", port, path: p }, (r) => { r.resume(); r.on("end", () => res(r.statusCode)); }).on("error", rej); });
let healthy = false;
for (let i = 0; i < 300 && !healthy; i++) { try { healthy = (await get("/")) === 200 && existsSync(SOCK); } catch { /* not yet */ } if (!healthy) await sleep(100); }
if (!healthy) { await cleanup(); throw new Error(`daemon did not come up; see ${daemonLog}`); }
console.log(`daemon pid ${daemon.pid} (group), port ${port}, socket ${SOCK}`);

// ── the slow route: a relay that holds each connection SLOW_MS before it forwards ─────────────────
const relayLog = [];
const relay = net.createServer((client) => {
  const entry = { acceptedAt: Date.now(), forwardedAt: null, clientClosedAt: null };
  relayLog.push(entry);
  client.pause();
  client.on("close", () => { entry.clientClosedAt = Date.now(); });
  client.on("error", () => { /* closed */ });
  setTimeout(() => {
    if (client.destroyed) return;
    entry.forwardedAt = Date.now();
    const up = net.connect(SOCK);
    up.on("error", () => client.destroy());
    client.pipe(up); up.pipe(client);
    client.resume();
  }, SLOW_MS);
});
await new Promise((r) => relay.listen(SLOW, r));

if (PROBE) {
  const probe = async (path) => {
    const t0 = Date.now();
    return await new Promise((res) => { http.get({ socketPath: SOCK, path }, (r) => { let n = 0; r.on("data", (c) => { n += c.length; }); r.on("end", () => res({ path, status: r.statusCode, bytes: n, ms: Date.now() - t0 })); }).on("error", (e) => res({ path, error: e.code })); });
  };
  for (const p of ["/", "/api/models", "/api/bundles", "/api/workspaces", "/api/records", `/api/session/${records[0].session_id}`]) console.log(JSON.stringify(await probe(p)));
  const t0 = Date.now();
  const many = await Promise.all(Array.from({ length: 50 }, () => probe("/api/models")));
  console.log("50 at once:", JSON.stringify(many.reduce((a, r) => { const k = r.error || r.status; a[k] = (a[k] || 0) + 1; return a; }, {})), `${Date.now() - t0} ms`);
  const post = (path, body) => new Promise((res) => { const payload = JSON.stringify(body); const req = http.request({ host: "127.0.0.1", port, path, method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } }, (r) => { const c = []; r.on("data", (x) => c.push(x)); r.on("end", () => res({ status: r.statusCode, body: Buffer.concat(c).toString().slice(0, 300) })); }); req.on("error", (e) => res({ error: e.code })); req.setTimeout(8000, () => { req.destroy(); res({ error: "no answer in 8 s" }); }); req.end(payload); });
  const ws = join(WORK, "live-ws"); mkdirSync(ws, { recursive: true });
  console.log("POST /api/session:", JSON.stringify(await post("/api/session", { driver: "deterministic", name: "p", workspace: ws, make_repository: false, driver_params: { script: [["bash", ["echo hi"]]] } })));
  relay.close();
  await cleanup();
  process.exit(0);
}

// ── electron ──────────────────────────────────────────────────────────────────────────────────────
const cfg = {
  work: WORK, out: OUT, fixtures: FIXTURES, port, sock: SOCK, slowSock: SLOW, records,
  burstPaths: ["/api/bundles", "/api/workspaces", "/api/records", `/api/session/${records[0].session_id}`],
};
const cfgPath = join(OUT, "cfg.json");
writeFileSync(cfgPath, JSON.stringify(cfg, null, 1));
const eenv = { ...process.env, PROTO_CFG: cfgPath };
for (const k of ["SUBSTRATE_HOME", "SUBSTRATE_TRACE_DIR", "SUBSTRATE_BOOT_ID", "SUBSTRATE_PARENT_PID", "SUBSTRATE_DAEMON_SOCK", "ELECTRON_RUN_AS_NODE"]) delete eenv[k];
const elog = (await import("node:fs")).openSync(join(OUT, "electron.log"), "a");
electron = spawn(join(REPO, "node_modules/.bin/electron"), [join(HERE, "main.cjs")], { detached: true, stdio: ["ignore", elog, elog], env: eenv });
console.log(`electron pid ${electron.pid} (group)`);
const code = await new Promise((res) => { const timer = setTimeout(() => { stopGroup(electron); res("timeout"); }, 240000); electron.on("exit", (c) => { clearTimeout(timer); res(c); }); });
console.log(`electron exited: ${code}`);
writeFileSync(join(OUT, "relay.json"), JSON.stringify(relayLog, null, 1));
relay.close();
await cleanup();

// ── captures in 651's format ──────────────────────────────────────────────────────────────────────
const resultsPath = join(OUT, "results.json");
if (!existsSync(resultsPath)) { console.error("no results.json"); process.exit(2); }
const lines = (events) => events.map((event) => `    ${JSON.stringify(event)}`).join(",\n");
const render = (name, streams) => `{\n  "record": ${JSON.stringify(name)},\n  "streams": {\n    "session": [\n${lines(streams.session)}\n    ],\n    "by_path": [\n${lines(streams.by_path)}\n    ]\n  }\n}\n`;
for (const n of [1, 2]) {
  const obs = JSON.parse(readFileSync(join(OUT, `obs-w${n}.json`), "utf8"));
  const dir = join(HERE, "captures", `w${n}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  cpSync(join(FIXTURES, "records"), join(dir, "records"), { recursive: true });
  for (const rec of records) writeFileSync(join(dir, `${rec.name}.json`), render(rec.name, { session: obs[`${rec.name}/session`], by_path: obs[`${rec.name}/by_path`] }));
}
cpSync(resultsPath, join(HERE, "results.json"));
cpSync(join(OUT, "relay.json"), join(HERE, "relay.json"));
console.log("captures written under prototype/captures/w1 and w2; results.json copied");
process.exit(code === 0 ? 0 : 1);
