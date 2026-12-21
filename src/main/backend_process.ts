// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow } from "electron";
import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import * as path from "node:path";
import { Signal } from "../shared/signals.gen";
import { distMain } from "./install_identity";
import { READBACK_TIMEOUT_MS } from "./backend_readiness";
import { log } from "./log_file";
import { atAppOrigin } from "./sender_check";
import {
  bootId,
  noteServerExit,
  noteServerLoss,
  noteServerSpawned,
  traceEmit,
  traceFolder,
} from "./trace/trace";

const KILL_GRACE_MS = 45_000;
const PORT_READBACK_RE = /^substrate-ui port=(\d+)$/m;
const WAITING_RE = /^substrate-ui waiting for the last server to stop$/m;
const SERVER_LOSS_RE = /^substrate-ui trace_lost=(\d+)$/;

type Daemon = {
  process: ChildProcessByStdio<null, Readable, Readable> | null;
  port: number | null;
  stdoutBuffer: string;
  lineBuffer: string;
  exited: boolean;
  stopRequested: boolean;
  spawnedAt: number;
  up: boolean;
  waitedForLast: boolean;
};

const daemon: Daemon = {
  process: null,
  port: null,
  stdoutBuffer: "",
  lineBuffer: "",
  exited: false,
  stopRequested: false,
  spawnedAt: 0,
  up: false,
  waitedForLast: false,
};

export const daemonPort = (): number | null => daemon.port;

export function daemonPortDeadline(): number {
  const waited = daemon.waitedForLast && !daemon.exited ? KILL_GRACE_MS : 0;
  return daemon.spawnedAt + READBACK_TIMEOUT_MS + waited;
}

export const daemonUp = (): boolean => daemon.up;

export function markDaemonUp(): void {
  daemon.up = true;
}

export const daemonRunning = (): boolean => daemon.process !== null && !daemon.exited;

export function whenDaemonExits(listener: () => void): void {
  daemon.process?.once("exit", listener);
}

export const appPageUrl = (): string =>
  "http://127.0.0.1:" + daemon.port + "/?atom-transcript=1&electron=1";

export const appPageUrlWithoutRestore = (): string =>
  "http://127.0.0.1:" + daemon.port + "/?atom-transcript=1&electron=1&no-restore=1";

export const isAppUrl = (url: string): boolean => atAppOrigin(url, daemon.port);

export function isOutsideApp(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const app_origin = new URL("http://127.0.0.1:" + daemon.port).origin;
    return new URL(url).origin !== app_origin;
  } catch {
    return true;
  }
}

export function stopDaemonGroup() {
  if (!daemon.process || daemon.exited || !daemon.process.pid) return;
  daemon.stopRequested = true;
  const pid = daemon.process.pid;
  try {
    process.kill(-pid, "SIGTERM");
    setTimeout(() => {
      if (!daemon.exited) {
        log("server still running " + KILL_GRACE_MS + "ms after SIGTERM; SIGKILL");
        try {
          process.kill(-pid, "SIGKILL");
        } catch {}
      }
    }, KILL_GRACE_MS);
  } catch {}
}

export function spawnDaemon(
  storeEnvironment: Record<string, string>,
  quitting: () => boolean,
  onDiedInUse: (code: number | null, signal: NodeJS.Signals | null) => void,
) {
  let exe, args, cwd;
  let pythonHome = null;
  if (app.isPackaged) {
    const resourcesDirectory = process.resourcesPath;
    exe = path.join(resourcesDirectory, "python", "bin", "python3");
    pythonHome = path.join(resourcesDirectory, "python");
    args = [path.join(resourcesDirectory, "app.asar.unpacked", "server.py"), "--port", "0"];
    cwd = resourcesDirectory;
  } else {
    exe = "uv";
    cwd = path.resolve(distMain(), "..");
    args = ["run", "python", path.join(cwd, "server.py"), "--port", "0"];
  }
  log("spawning server: " + exe + " " + args.join(" ") + " (cwd=" + cwd + ")");
  noteServerSpawned();
  daemon.lineBuffer = "";
  const traceDir = traceFolder();
  const child = spawn(exe, args, {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
    env: {
      ...process.env,
      PYTHONUNBUFFERED: "1",
      PYTHONDONTWRITEBYTECODE: "1",
      SUBSTRATE_PARENT_PID: String(process.pid),
      ...storeEnvironment,
      SUBSTRATE_BOOT_ID: bootId(),
      ...(traceDir ? { SUBSTRATE_TRACE_DIR: traceDir } : {}),
      ...(pythonHome ? { PYTHONHOME: pythonHome } : {}),
    },
  });
  daemon.process = child;
  daemon.spawnedAt = Date.now();
  if (typeof child.pid === "number")
    traceEmit(Signal.SERVER_SPAWNED, { pid: child.pid, packaged: app.isPackaged });
  child.stdout.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    process.stderr.write(
      text.replace(/(^|\n)(?=.)/g, (_m: string, nl: string) =>
        nl === "\n" || daemon.lineBuffer === "" ? nl + "[server] " : nl,
      ),
    );
    daemon.lineBuffer += text;
    const lines = daemon.lineBuffer.split("\n");
    daemon.lineBuffer = lines.pop() as string;
    for (const line of lines) {
      const loss = SERVER_LOSS_RE.exec(line);
      if (!loss) continue;
      const total = Number(loss[1]);
      noteServerLoss(total);
    }
    if (daemon.port === null) {
      daemon.stdoutBuffer += text;
      daemon.waitedForLast ||= WAITING_RE.test(daemon.stdoutBuffer);
      const match = daemon.stdoutBuffer.match(PORT_READBACK_RE);
      if (match) {
        daemon.port = Number(match[1]);
        traceEmit(Signal.SERVER_BOUND, { port: daemon.port, ms: Date.now() - daemon.spawnedAt });
      }
    }
  });
  let stderrTail = "";
  child.stderr.on("data", (chunk: Buffer) => {
    process.stderr.write("[server-stderr] " + chunk.toString("utf8"));
    stderrTail = (stderrTail + chunk.toString()).slice(-4096);
  });
  child.on("exit", (code, signal) => {
    daemon.exited = true;
    const diedInUse = daemon.up && !quitting();
    daemon.up = false;
    noteServerExit(code);
    const lastLine =
      stderrTail
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .pop() ?? "";
    const died = /^(?:[A-Za-z_][\w.]*\.)?([A-Z]\w*(?:Error|Exception|Interrupt|Exit))(?::|$)/.exec(
      lastLine,
    );
    traceEmit(Signal.SERVER_EXITED, {
      code: code ?? null,
      signal: signal ?? null,
      expected: daemon.stopRequested,
      ...(died ? { error_type: died[1] } : {}),
    });
    log("server exited code=" + code + " signal=" + signal);
    for (const win of BrowserWindow.getAllWindows())
      win.webContents.send("server:dead", { code, signal });
    if (diedInUse) onDiedInUse(code, signal);
  });
}
