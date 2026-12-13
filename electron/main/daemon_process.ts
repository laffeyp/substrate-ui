// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow } from "electron";
import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import * as path from "node:path";
import { Signal } from "../signals.gen";
import { distMain } from "./install_identity";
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

// server.py's SIGTERM handler runs `shutdown_all_sessions(per_session_timeout=10.0)`.
// With N live sessions this budget can approach N*10s. 3s SIGKILL grace cut
// clean shutdowns short and left sessions `interrupted` on next boot (Review
// 2026-09-28 § F9). Give the server enough time to finish its own
// shutdown work; still hard-cap so a wedged daemon can't hold the app open.
// Sprint 519: later than server.py's SHUTDOWN_HARD_DEADLINE_S (40 s), so the server ends itself
// first; its sweep stops starting sessions at SHUTDOWN_SWEEP_DEADLINE_S (30 s).
// tests/test_quit_clocks_519.py holds the order.
const KILL_GRACE_MS = 45_000;
const PORT_READBACK_RE = /^substrate-ui port=(\d+)$/m;
const SERVER_LOSS_RE = /^substrate-ui trace_lost=(\d+)$/;

// Two launch paths — source and packaged — differ in every path.
// Source: substrate-ui/ sits next to substrate/; `uv run python`
// resolves the substrate venv from the sibling repo.
// Packaged: the app is signed and installed under /Applications; the
// bundled Python interpreter sits at Contents/Helpers/python3 and
// server.py sits at Contents/Resources/app.asar.unpacked/server.py.
// Nothing outside the bundle is referenced when packaged — a user's
// Mac has no sibling substrate/ checkout.
//
// `app.isPackaged` is Electron's own API for this test. `process.
// resourcesPath` is NOT — it points inside Electron's own dev bundle
// during source-mode runs (Sprint 088 detection bug, 2026-09-27).
const sourceSubstrateRoot = () => path.resolve(distMain(), "..", "..", "substrate");
const sourceServerPath = () => path.resolve(distMain(), "..", "server.py");

type Daemon = {
  process: ChildProcessByStdio<null, Readable, Readable> | null;
  port: number | null;
  stdoutBuffer: string;
  lineBuffer: string;
  // Set from the process's "exit" event. ChildProcess.killed only turns
  // true when ChildProcess.kill() is used; the group kill below uses
  // process.kill(-pid), so `killed` never reflects a real exit.
  exited: boolean;
  // Set when main itself stops the server (quit, a failed startup): SERVER_EXITED.expected.
  stopRequested: boolean;
  spawnedAt: number;
  // true from the backend's first health check to its exit
  up: boolean;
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
};

export const daemonPort = (): number | null => daemon.port;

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
    // Negative pid targets the process group. detached: true at
    // spawn made this child the group leader; uv run python + its
    // python child come down together. Matches the pattern at
    // harness/shakeout/lib/server.ts:22-45.
    process.kill(-pid, "SIGTERM");
    setTimeout(() => {
      if (!daemon.exited) {
        log("server still running " + KILL_GRACE_MS + "ms after SIGTERM; SIGKILL");
        try {
          process.kill(-pid, "SIGKILL");
        } catch {
          /* already gone */
        }
      }
    }, KILL_GRACE_MS);
  } catch {
    /* already gone */
  }
}

export function spawnDaemon(
  storeEnvironment: Record<string, string>,
  quitting: () => boolean,
  onDiedInUse: (code: number | null, signal: NodeJS.Signals | null) => void,
) {
  // Packaged vs source: Electron's `app.isPackaged` is the one right
  // test. Sprint 089 A1.
  let exe, args, cwd;
  let pythonHome = null;
  if (app.isPackaged) {
    // Bundled interpreter at Contents/Resources/python/bin/python3
    // (Sprint 089 B3 explicitly deferred moving it to Contents/
    // Helpers/ for the first pass; accept the placement deviation).
    // server.py at Contents/Resources/app.asar.unpacked/server.py.
    // Working directory is Contents/Resources so CPython's home-
    // directory resolution finds its stdlib.
    const resourcesDirectory = process.resourcesPath;
    exe = path.join(resourcesDirectory, "python", "bin", "python3");
    // F10: python3 is a symlink into Contents/Frameworks/python-native; Python resolves its home
    // from the real file's location, so name the home (the stdlib lives in Resources/python).
    pythonHome = path.join(resourcesDirectory, "python");
    args = [path.join(resourcesDirectory, "app.asar.unpacked", "server.py"), "--port", "0"];
    cwd = resourcesDirectory;
  } else {
    exe = "uv";
    args = ["run", "python", sourceServerPath(), "--port", "0"];
    cwd = sourceSubstrateRoot();
  }
  log("spawning server: " + exe + " " + args.join(" ") + " (cwd=" + cwd + ")");
  // A new server process counts its trace losses from zero.
  noteServerSpawned();
  daemon.lineBuffer = "";
  const traceDir = traceFolder();
  const child = spawn(exe, args, {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
    // PYTHONDONTWRITEBYTECODE: Apple's `xcode/embedding-nonstandard-
    // code-structures-in-a-bundle` names Python's default `.pyc`
    // write next to `.py` files as breaking the seal on the code
    // signature. Suppress writes entirely inside the packaged .app.
    // Source-mode gets it too — cheap, prevents `__pycache__` litter
    // in the checkout. Sprint 089 A2.
    // SUBSTRATE_PARENT_PID: the backend's watchdog exits when THIS process
    // dies, even when `uv` sits between us in source mode (Sprint 094).
    env: {
      ...process.env,
      PYTHONUNBUFFERED: "1",
      PYTHONDONTWRITEBYTECODE: "1",
      SUBSTRATE_PARENT_PID: String(process.pid),
      ...storeEnvironment,
      // The trace (item 2): the server writes server.jsonl into this launch's folder.
      SUBSTRATE_BOOT_ID: bootId(),
      ...(traceDir ? { SUBSTRATE_TRACE_DIR: traceDir } : {}),
      ...(pythonHome ? { PYTHONHOME: pythonHome } : {}),
    },
  });
  daemon.process = child;
  daemon.spawnedAt = Date.now();
  // A spawn that fails has no pid (its "error" event follows); there is then no server to name.
  if (typeof child.pid === "number")
    traceEmit(Signal.SERVER_SPAWNED, { pid: child.pid, packaged: app.isPackaged });
  child.stdout.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    // Every line of the server's stdout is labelled, not every chunk: one chunk can hold several
    // lines (the trace-loss report and the boot-scan line land together under
    // SUBSTRATE_SERVER_TRACE_CAP), and a reader matching "[server] <line>" must find each of them.
    // A line split across chunks is labelled once, at its start.
    process.stderr.write(
      text.replace(/(^|\n)(?=.)/g, (_m: string, nl: string) =>
        nl === "\n" || daemon.lineBuffer === "" ? nl + "[server] " : nl,
      ),
    );
    // The server's trace losses (daemon/trace.py _Trace): each report is its running total; main
    // writes the difference to main.jsonl as TRACE_LOST (process server) and counts it on
    // APP_QUIT_COMPLETED.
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
      const match = daemon.stdoutBuffer.match(PORT_READBACK_RE);
      if (match) {
        daemon.port = Number(match[1]);
        traceEmit(Signal.SERVER_BOUND, { port: daemon.port, ms: Date.now() - daemon.spawnedAt });
      }
    }
  });
  // The end of the server's stderr, for SERVER_EXITED.error_type (v0.24): a server that dies prints
  // its traceback last, and a crash before its trace opened (an import that fails) leaves no other
  // cause.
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
    // expected false is the incident: the backend stopped while the app still needed it.
    traceEmit(Signal.SERVER_EXITED, {
      code: code ?? null,
      signal: signal ?? null,
      expected: daemon.stopRequested,
      ...(died ? { error_type: died[1] } : {}),
    });
    log("server exited code=" + code + " signal=" + signal);
    for (const win of BrowserWindow.getAllWindows())
      win.webContents.send("server:dead", { code, signal });
    // UI sprint 102: the backend died while the app was in use (not quitting, not starting).
    // Nothing listened for `server:dead`, so the window sat with dead streams and failing turns
    // and no word why. Say so, and offer the two ways out.
    if (diedInUse) onDiedInUse(code, signal);
  });
}
