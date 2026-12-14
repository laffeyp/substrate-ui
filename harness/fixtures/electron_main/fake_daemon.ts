// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Launch } from "../../library/launch";
import { scratchDir } from "../../library/scratch_folders";

// ── the fake daemon (part 1) ──────────────────────────────────────────────────────────────────────

const FAKE_DAEMON = `
const http = require("http"), fs = require("fs");
const cfg = JSON.parse(fs.readFileSync(process.env.FAKE_DAEMON_CONFIG, "utf8"));
const log = (o) => fs.appendFileSync(cfg.log, JSON.stringify(Object.assign({ t: Date.now() }, o)) + "\\n");
let health = 0, page = 0;
const server = http.createServer((req, res) => {
  const base = { method: req.method, url: req.url, host: req.headers.host };
  if (req.url === "/") {
    const n = health++;
    const answer = n < cfg.steps.length ? cfg.steps[n] : cfg.after;
    log(Object.assign({ kind: "health", n, answer }, base));
    if (answer === "hang") { req.on("close", () => log({ kind: "closed", n })); return; }
    if (answer === 301) { res.writeHead(301, { Location: "/elsewhere" }); res.end(); return; }
    res.writeHead(answer, { "Content-Type": "text/html" });
    res.end("<title>fake daemon</title>");
    return;
  }
  log(Object.assign({ kind: "page", n: page++ }, base));
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end("<title>fake daemon page</title>");
});
server.listen(0, "127.0.0.1", () => {
  log({ kind: "listening", port: server.address().port });
  console.log("substrate-ui port=" + server.address().port);
});
setInterval(() => { try { process.kill(Number(process.env.SUBSTRATE_PARENT_PID), 0); } catch (e) { process.exit(0); } }, 1000);
`;

export interface DaemonLog { kind: "listening" | "health" | "page" | "closed"; n?: number; url?: string; method?: string; host?: string; t: number; answer?: number | string; port?: number }
export type Answer = number | "hang";
export interface Fake { env: Record<string, string>; log: () => DaemonLog[] }
/** The files that make the app start a fake daemon: `uv` first on PATH, and a SHELL whose PATH report keeps it there. */
export function fakeDaemon(launch: Launch, steps: Answer[], after: number): Fake {
  const dir = scratchDir("health-nav-fake-");
  const logFile = join(dir, "daemon.jsonl");
  const config = join(dir, "daemon.json");
  const script = join(dir, "daemon.js");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(logFile, "");
  writeFileSync(config, JSON.stringify({ steps, after, log: logFile }));
  writeFileSync(script, FAKE_DAEMON);
  writeFileSync(join(bin, "uv"), `#!/bin/sh\nexec "${process.execPath}" "${script}"\n`);
  chmodSync(join(bin, "uv"), 0o755);
  writeFileSync(join(dir, "shell"), "#!/bin/sh\nprintf '__SUBSTRATE_PATH__%s__SUBSTRATE_PATH__' \"$PATH\"\n");
  chmodSync(join(dir, "shell"), 0o755);
  return {
    env: { ...launch.options.env, PATH: `${bin}:${process.env.PATH ?? ""}`, SHELL: join(dir, "shell"), FAKE_DAEMON_CONFIG: config },
    log: () => readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as DaemonLog),
  };
}
