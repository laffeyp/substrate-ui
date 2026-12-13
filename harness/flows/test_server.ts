// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Server-lifecycle control for the shakeout harness. Owns the
// server.py subprocess. Supports start / stop / SIGSTOP / SIGCONT so
// the refused-open, interrupt, and stream-reconnect flows can drive
// real failure modes.

import { spawn, ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { join } from "node:path";
import { scratchDir } from "../library/scratch_folders";
import { shakeoutOutDir } from "../library/run_folder";

const REPO_ROOT = join(__dirname, "..", "..");
const SUBSTRATE_ROOT = join(REPO_ROOT, "..", "substrate");
const SERVER_PATH = join(REPO_ROOT, "server.py");

export const INHERITED_LAUNCH_VARS = [
  "SUBSTRATE_TRACE_DIR",
  "SUBSTRATE_BOOT_ID",
  "SUBSTRATE_PARENT_PID",
] as const;

export function serverEnv(
  parent: NodeJS.ProcessEnv,
  substrateHome: string,
  app?: string,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...parent };
  for (const k of INHERITED_LAUNCH_VARS) delete env[k];
  return {
    ...env,
    SUBSTRATE_HOME: substrateHome,
    PYTHONUNBUFFERED: "1",
    PYTHONDONTWRITEBYTECODE: "1",
    ...(app ? { PYTHONHOME: join(app, "Contents", "Resources", "python") } : {}),
  };
}

export class ServerHandle {
  private proc: ChildProcess | null = null;
  private port = Number(process.env.SHAKEOUT_PORT || "0");
  private logPath = join(shakeoutOutDir(), "server.log");
  readonly substrateHome: string;

  constructor() {
    this.substrateHome = scratchDir("shakeout-home-");
  }

  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  async start(): Promise<void> {
    if (this.proc) return;
    if (this.port) await this.requirePortFree();
    fs.mkdirSync(shakeoutOutDir(), { recursive: true });
    const out = fs.openSync(this.logPath, "a");
    const app = process.env.SHAKEOUT_APP;
    const portArgument = String(this.port);
    const [exe, args, cwd] = app
      ? [
          join(app, "Contents", "Resources", "python", "bin", "python3"),
          [
            join(app, "Contents", "Resources", "app.asar.unpacked", "server.py"),
            "--port",
            portArgument,
          ],
          join(app, "Contents", "Resources"),
        ]
      : ["uv", ["run", "python", SERVER_PATH, "--port", portArgument], SUBSTRATE_ROOT];
    this.proc = spawn(exe as string, args as string[], {
      cwd: cwd as string,
      detached: true,
      stdio: ["ignore", "pipe", out],
      env: serverEnv(process.env, this.substrateHome, app),
    });
    const bound = await this.readPort(this.proc, out, 30000);
    if (!this.port) this.port = bound;
    await this.waitHealthy(30000);
  }

  private readPort(child: ChildProcess, log: number, timeoutMs: number): Promise<number> {
    return new Promise<number>((resolve, reject) => {
      let pending = "";
      let found = false;
      const timer = setTimeout(
        () => reject(new Error(`server printed no port line within ${timeoutMs}ms`)),
        timeoutMs,
      );
      child.stdout!.on("data", (chunk: Buffer) => {
        fs.writeSync(log, chunk);
        if (found) return;
        pending += chunk.toString("utf8");
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines) {
          const match = /^substrate-ui port=(\d+)$/.exec(line);
          if (match) {
            found = true;
            clearTimeout(timer);
            resolve(Number(match[1]));
            return;
          }
        }
      });
      child.once("exit", () => {
        clearTimeout(timer);
        reject(new Error("server exited before printing its port line"));
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.proc) return;
    const p = this.proc;
    this.proc = null;
    if (p.pid) {
      try {
        process.kill(-p.pid, "SIGTERM");
      } catch {
        try {
          p.kill("SIGTERM");
        } catch {}
      }
    }
    await new Promise<void>((resolve) => {
      p.once("exit", () => resolve());
      setTimeout(() => resolve(), 3000);
    });
    await this.waitPortFree(5000);
    if (p.pid) {
      try {
        process.kill(-p.pid, "SIGKILL");
      } catch {}
    }
  }

  private async requirePortFree(): Promise<void> {
    const net = await import("node:net");
    const free = await new Promise<boolean>((resolve) => {
      const s = net.createServer();
      s.once("error", () => resolve(false));
      s.once("listening", () => {
        s.close(() => resolve(true));
      });
      s.listen(this.port, "127.0.0.1");
    });
    if (free) return;
    const { execSync } = await import("node:child_process");
    let pid = "";
    try {
      pid = execSync(`lsof -iTCP:${this.port} -sTCP:LISTEN -t`, { encoding: "utf8" }).trim();
    } catch {}
    throw new Error(
      `port ${this.port} already bound${pid ? ` (pid ${pid})` : ""}. ` +
        `Refusing to start — a squatter subverts every refused/reconnect flow. ` +
        `Kill it first: kill ${pid || `$(lsof -iTCP:${this.port} -sTCP:LISTEN -t)`}`,
    );
  }

  private async waitPortFree(timeoutMs: number): Promise<void> {
    const net = await import("node:net");
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const free = await new Promise<boolean>((resolve) => {
        const s = net.createServer();
        s.once("error", () => resolve(false));
        s.once("listening", () => {
          s.close(() => resolve(true));
        });
        s.listen(this.port, "127.0.0.1");
      });
      if (free) return;
      await sleep(100);
    }
  }

  freeze(): void {
    if (!this.proc?.pid) throw new Error("server not running; cannot SIGSTOP");
    process.kill(-this.proc.pid, "SIGSTOP");
  }

  thaw(): void {
    if (!this.proc?.pid) throw new Error("server not running; cannot SIGCONT");
    process.kill(-this.proc.pid, "SIGCONT");
  }

  async kill(): Promise<void> {
    if (!this.proc) return;
    const p = this.proc;
    this.proc = null;
    if (p.pid) {
      try {
        process.kill(-p.pid, "SIGKILL");
      } catch {
        try {
          p.kill("SIGKILL");
        } catch {}
      }
    }
    await new Promise<void>((resolve) => {
      p.once("exit", () => resolve());
      setTimeout(() => resolve(), 2000);
    });
    await this.waitPortFree(5000);
  }

  async waitHealthy(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        const r = await fetch(this.baseUrl + "/api/models");
        if (r.ok) return;
      } catch {}
      await sleep(100);
    }
    throw new Error(`server did not become healthy within ${timeoutMs}ms`);
  }

  isRunning(): boolean {
    return this.proc !== null;
  }
}
