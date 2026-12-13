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

/** A running app's backend names its launch's trace folder, boot id and own pid in these; a
 * session's `bash` inherits them (sprint 487). A test server that kept them would append to the
 * running app's `server.jsonl` under its boot id and watch its pid, so they are dropped. */
export const INHERITED_LAUNCH_VARS = [
  "SUBSTRATE_TRACE_DIR",
  "SUBSTRATE_BOOT_ID",
  "SUBSTRATE_PARENT_PID",
] as const;

/** The test server's environment: the parent's, less the running app's launch variables, with its
 * own store. */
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
    // the packaged interpreter is a symlink into Contents/Frameworks (F10); name its home
    ...(app ? { PYTHONHOME: join(app, "Contents", "Resources", "python") } : {}),
  };
}

export class ServerHandle {
  private proc: ChildProcess | null = null;
  // The port is chosen at the first start (SHAKEOUT_PORT pins it) and kept across restarts, so the
  // refused/reconnect flows reconnect to the same address. It is never the 8765 a standalone
  // server.py and the CLI's TCP fallback default to (lens audit F370).
  private port = Number(process.env.SHAKEOUT_PORT || "0");
  private logPath = join(shakeoutOutDir(), "server.log");
  readonly substrateHome: string;

  constructor() {
    this.substrateHome = scratchDir("shakeout-home-");
  }

  /** The address the server answers on; read it at call time, after start(). */
  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  async start(): Promise<void> {
    if (this.proc) return;
    if (this.port) await this.requirePortFree();
    fs.mkdirSync(shakeoutOutDir(), { recursive: true });
    const out = fs.openSync(this.logPath, "a");
    // detached:true puts the child in its own process group so we can
    // signal the whole group (uv + python). Killing only uv leaves the
    // python child running and holding the port.
    // SHAKEOUT_APP=<path to Substrate.app> runs the flows against a PACKAGED bundle: its own
    // interpreter and its own server.py, spawned the way electron/main.ts spawns them
    // (Sprint 098; the parity gate Sprint 091 named and never built).
    // PYTHONDONTWRITEBYTECODE: a .pyc written inside a signed bundle breaks its seal.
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
    // Negative pid targets the whole process group (uv wraps python;
    // signalling only uv leaves python holding the port).
    if (p.pid) {
      try {
        process.kill(-p.pid, "SIGTERM");
      } catch {
        try {
          p.kill("SIGTERM");
        } catch {
          /* already dead */
        }
      }
    }
    await new Promise<void>((resolve) => {
      p.once("exit", () => resolve());
      setTimeout(() => resolve(), 3000);
    });
    await this.waitPortFree(5000);
    // Belt and braces: if anything is still listening on the port,
    // SIGKILL its group.
    if (p.pid) {
      try {
        process.kill(-p.pid, "SIGKILL");
      } catch {
        /* ok */
      }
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
    } catch {
      /* lsof returns non-zero if empty */
    }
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

  /** Immediate SIGKILL — no graceful shutdown, no SessionEnded envelope,
   * socket RSTs. Use this to simulate a server crash mid-stream; a plain
   * stop() sends SIGTERM and the server's shutdown handler emits
   * SessionEnded before dying, which the client handles gracefully. */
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
        } catch {
          /* already dead */
        }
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
      } catch {
        /* keep waiting */
      }
      await sleep(100);
    }
    throw new Error(`server did not become healthy within ${timeoutMs}ms`);
  }

  isRunning(): boolean {
    return this.proc !== null;
  }
}
