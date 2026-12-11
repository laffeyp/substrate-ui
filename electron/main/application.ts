// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app, BrowserWindow, MessageChannelMain, shell, ipcMain, dialog, screen, utilityProcess } from "electron";
import { spawn, spawnSync, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { installMenu } from "../menu";
import { commitsFromPlist } from "../build_commits";
import { createChecker, type Broken, type Checker, type CheckedRecord } from "./invariants/checker";
import { Signal, VOCAB_VERSION, AppBootedHomeKind, AppQuitRequestedCause, ChildProcessGoneReason, ChildProcessGoneType, DeepLinkReceivedLinkKind, DiffReadBase, FileReadEncoding, FileWrittenEncoding, FileWrittenWritten, FilesReplacePreparedScope, MainFaultedSource, NativeDialogClosedDialog, NativeDialogClosedOutcome, NavigationBlockedTargetKind, PortClosedHost, PortClosedReason, PortOpenedHost, PortOpenedReason, RendererGoneReason, RendererRecoveryChosenAction, RequestCancelledReason, RequestCancelledRouteFamily, RendererRecoveryOfferedReason, TraceLostProcess, TraceOpenedProcess, ServiceHostStartedReason, ServiceHostStoppedReason, WindowFaultedSource, WindowHostStartedReason, WindowHostStoppedReason, WindowOpenedCause, type SignalPayloads } from "../signals.gen";
const distMain = () => path.join(__dirname, "..");

// ── The trace (vocabulary v0.7; plan process/planning/2026-11-05-sdd-signals, item 2) ─────────────
// Each launch writes <logs>/traces/<boot_id>/: main.jsonl (main's records), window-<id>.jsonl (each
// window's records, received over native:signal) and server.jsonl (written by server.py, which gets
// the folder and the boot id in its environment). One JSON object per line. Every line carries the
// record context: boot_id, process, proc_seq (the order key), wall (recorded, never used to order),
// window_id. Writes are synchronous appends to an open descriptor, so lines stay in order and every
// failure is seen: it is counted, and the next line that can be written is a TRACE_LOST with the
// count. The server reports its own losses on stdout and main records them (TRACE_LOST, process
// server). No file has a size cap and no launch folder is removed ("no cap on the trace",
// 2026-11-05); SUBSTRATE_TRACE_CAP caps the window files and SUBSTRATE_SERVER_TRACE_CAP the
// server's, for the loss gate only.
// SUBSTRATE_TRACE_CAP (bytes) is a test seam: harness/shakeout/trace_files.ts sets it low to force losses.
let TRACE_FILE_CAP = Infinity;
/** Sprint 449: a gate's launch (harness/library/launch.ts `launchArgs` sets SUBSTRATE_GATE_ISOLATE=1). The gates
 *  run while a person works on the same machine, and their windows open on the screen in use: each window takes no
 *  focus, so the person's keys stay in their own app, and lets the OS's mouse through, since a buttonless move ends
 *  a drag's pointer capture (BLACKBOARD 2026-11-10). Playwright's input is injected into the page and still arrives. */
const GATE_ISOLATED = process.env.SUBSTRATE_GATE_ISOLATE === "1";
const RAPID_CRASH_GUARD_MS = 60_000;
const lastReopenAt = new Map<number, number>();
const unresponsiveDialogShown = new Set<number>();
let BOOT_ID: string;
/** One trace file's state: its descriptor, byte and loss counts, and the lines waiting to be written. */
type TraceFile = { fd: number | null; bytes: number; lost: number; unreported: number; announced: boolean; capped: boolean; queue: string[]; draining: boolean };
/** A record main held before its trace opened (sprint 374): written after APP_BOOTED and TRACE_OPENED. */
type HeldRecord = { tag: Signal; payload: SignalPayloads[Signal]; windowId: number | null; wall: string };
const trace: {
  dir: string | null; opened: boolean; closed: boolean; held: HeldRecord[]; files: Map<string, TraceFile>;
  written: number; lost: number; mainSeq: number; windowSeq: Map<string, number>; windowsOpened: number; serverLost: number;
  serverExitCode?: number | null; sealing: boolean;
} = { dir: null, opened: false, closed: false, held: [], files: new Map(), written: 0, lost: 0, mainSeq: 0, windowSeq: new Map(), windowsOpened: 0, serverLost: 0, sealing: false };

function traceFile(name: string, dir: string) {
  let f = trace.files.get(name);
  if (f) return f;
  f = { fd: null, bytes: 0, lost: 0, unreported: 0, announced: false, capped: false, queue: [], draining: false };
  try { f.fd = fs.openSync(path.join(dir, name), "a"); } catch { f.fd = null; }
  trace.files.set(name, f);
  return f;
}

// Sprint 532: the hot path no longer blocks main's thread on each write. A line is accepted into the
// file's queue synchronously — the cap, byte and loss accounting below stay synchronous, so the loss
// gate (SUBSTRATE_TRACE_CAP) and the TRACE_LOST reporting are unchanged — and drained to disk with
// async fs.write, one write in flight per file so lines keep their order. Electron's guidance is to
// keep synchronous file I/O off the main thread; a 25,000-chunk streaming session stays responsive.
// `trace.sealing` is set at the quit flush: the async drain stops continuing and flushTraceSync writes
// what is left, so the trace is whole before the fds close.
function drainTrace(f: TraceFile) {
  if (trace.sealing) return;
  if (f.fd === null) { f.queue.length = 0; f.draining = false; return; }
  if (f.queue.length === 0) { f.draining = false; return; }
  f.draining = true;
  const line = f.queue.shift() as string;
  fs.write(f.fd, line, (err) => {
    if (err) { f.lost += 1; f.unreported += 1; trace.lost += 1; } else { trace.written += 1; }
    drainTrace(f);
  });
}

function traceWrite(name: string, record: unknown) {
  if (!trace.dir) return false;
  const f = traceFile(name, trace.dir);
  let line: string;
  try {
    line = JSON.stringify(record) + "\n";
  } catch {
    // A record too large to serialize as one string (RangeError: Invalid string length) must not
    // throw out of the writer and crash main; count it as a lost write, like a failed write.
    f.lost += 1; f.unreported += 1; trace.lost += 1;
    return false;
  }
  // The test cap binds window files only: main.jsonl must stay whole to report their losses.
  const cap = name.startsWith("window-") ? TRACE_FILE_CAP : Infinity;
  if (f.fd !== null && !f.capped && f.bytes + line.length <= cap) {
    f.bytes += line.length;
    f.queue.push(line);
    if (!f.draining) drainTrace(f);
    return true;
  } else if (f.fd !== null && !f.capped) {
    f.capped = true;
  }
  f.lost += 1; f.unreported += 1; trace.lost += 1;
  return false;
}

// At quit, drain every file's queue synchronously so the trace is whole and the written/lost counts are
// final before the closing record (S2) and the fd close. `trace.sealing` stops the async drain from
// racing these writes; a single in-flight async write (already handed to libuv) completes on its own.
function flushTraceSync() {
  trace.sealing = true;
  for (const f of trace.files.values()) {
    if (f.fd === null) { f.queue.length = 0; continue; }
    while (f.queue.length > 0) {
      const line = f.queue.shift() as string;
      try { fs.writeSync(f.fd, line); trace.written += 1; } catch { f.lost += 1; f.unreported += 1; trace.lost += 1; }
    }
  }
}

// A file's losses reach main.jsonl as TRACE_LOST: the first loss at once, later ones as one count
// when that file next writes (a capped file never does; its total is on APP_QUIT_COMPLETED).
function reportLoss(name: string, processName: TraceLostProcess, wrote: boolean) {
  const f = trace.files.get(name);
  if (!f || f.unreported === 0) return;
  if (f.announced && !wrote) return;
  const count = f.unreported;
  f.unreported = 0; f.announced = true;
  mainRecord(Signal.TRACE_LOST, { process: processName, count });
}

// The runtime checker (plan item 5, sprint 373; electron/main/invariants): every record main writes, its
// own and each window's, goes past the vocabulary's rules in the order it is written, whether or not
// the write succeeded; a record that breaks one is followed in main.jsonl by an INVARIANT_BROKEN.
// The timing rules (sprint 375) are also checked on a timer, so a wait that no record ends still
// breaks when its window passes; the timer does not hold the app open.
let checker: Checker;
function writeBroken(found: Broken[]) {
  for (const b of found) mainRecord(Signal.INVARIANT_BROKEN, { rule: b.rule, context: b.context }, b.window_id);
}
// The server writes server.jsonl itself (daemon/trace.py _Trace). Its records reach the checker from that
// file as it grows (sprint 376): read before each record main checks, on the timer, and at the close.
// A line cut short by the read waits, as bytes, for the rest.
let serverTail: { offset: number; rest: Buffer; reading: boolean };
function readServerRecords() {
  if (!trace.dir || serverTail.reading) return;
  serverTail.reading = true;
  let fd: number | null = null;
  try {
    fd = fs.openSync(path.join(trace.dir, "server.jsonl"), "r");
    const size = fs.fstatSync(fd).size;
    if (size <= serverTail.offset) return;
    const chunk = Buffer.alloc(size - serverTail.offset);
    fs.readSync(fd, chunk, 0, chunk.length, serverTail.offset);
    serverTail.offset = size;
    const bytes = Buffer.concat([serverTail.rest, chunk]);
    const end = bytes.lastIndexOf(10);
    serverTail.rest = bytes.subarray(end + 1);
    for (const line of bytes.subarray(0, end + 1).toString("utf8").split("\n")) {
      if (!line) continue;
      let rec: CheckedRecord;
      try { rec = JSON.parse(line) as CheckedRecord; } catch { continue; }
      writeBroken(checker.see(rec));
    }
  } catch { /* no server.jsonl yet */ } finally {
    if (fd !== null) fs.closeSync(fd);
    serverTail.reading = false;
  }
}
function checkRecord(rec: CheckedRecord) { readServerRecords(); writeBroken(checker.see(rec)); }

let inMainRecord = false;
// Main's records, typed by tag from the vocabulary (signals.gen.ts, sprint 363). windowId: the window a
// record is about (WINDOW_*, NATIVE_DIALOG_CLOSED, MENU_COMMAND_SENT, ...), in the record context's
// window_id; null for the app as a whole.
function mainRecord<K extends Signal>(tag: K, payload: SignalPayloads[K], windowId: number | null = null) {
  // After the closing record nothing can report a loss in the trace; say it on stderr (substrate.log).
  if (trace.closed) { process.stderr.write("[electron] trace closed; " + tag + " not written\n"); return false; }
  // Before the trace opens (an open-url on a cold launch comes before whenReady, sprint 374), a record
  // is held, and openTrace writes it after APP_BOOTED and TRACE_OPENED, so APP_BOOTED stays first (S1).
  if (!trace.opened) { trace.held.push({ tag, payload, windowId, wall: new Date().toISOString() }); return true; }
  return writeMainRecord(tag, payload, windowId, new Date().toISOString());
}

function writeMainRecord(tag: Signal, payload: SignalPayloads[Signal], windowId: number | null, wall: string) {
  const rec = { boot_id: BOOT_ID, process: "main", proc_seq: trace.mainSeq++, wall, window_id: windowId, name: tag, payload };
  const wrote = traceWrite("main.jsonl", rec);
  // The checker emits an INVARIANT_BROKEN through mainRecord when a record breaks a rule; that note
  // must be written but NOT itself checked, or it recurses — checkRecord → writeBroken → mainRecord →
  // writeMainRecord → checkRecord — and the nested contexts grow until JSON.stringify overflows and
  // main crashes (RangeError: Invalid string length). inMainRecord breaks the cycle: only the
  // top-level record is checked; notes written during that check are not re-checked.
  if (!inMainRecord) {
    inMainRecord = true;
    try { checkRecord(rec); } finally { inMainRecord = false; }
  }
  return wrote;
}

// main's own records; a loss on main.jsonl is reported by the next main record that is written.
function traceEmit<K extends Signal>(tag: K, payload: SignalPayloads[K], windowId: number | null = null) {
  const wrote = mainRecord(tag, payload, windowId);
  if (!inMainRecord) { inMainRecord = true; reportLoss("main.jsonl", TraceLostProcess.MAIN, wrote); inMainRecord = false; }
}

// A commit with uncommitted changes in the paths the build ships is "<sha>+dirty", so a trace never
// names code it was not built from. The paths are scripts/release.sh's clean-tree check.
function gitHead(dir: string, paths: string[]) {
  try {
    const r = spawnSync("git", ["-C", dir, "rev-parse", "--short=12", "HEAD"], { encoding: "utf8", timeout: 2000 });
    if (r.status !== 0) return "unrecorded";
    const st = spawnSync("git", ["-C", dir, "status", "--porcelain", "--", ...paths], { encoding: "utf8", timeout: 5000 });
    if (st.status !== 0) return r.stdout.trim() + "+unknown";
    return r.stdout.trim() + (st.stdout.trim() ? "+dirty" : "");
  } catch { return "unrecorded"; }
}

function buildCommits() {
  if (app.isPackaged) {
    try {
      return commitsFromPlist(fs.readFileSync(path.join(process.resourcesPath, "..", "Info.plist"), "utf8"));
    } catch { return { app_commit: "unrecorded", kernel_commit: "unrecorded" }; }
  }
  return {
    app_commit: gitHead(path.join(distMain(), ".."), [".", ":!runs/packaged", ":!captures"]),
    kernel_commit: gitHead(path.join(distMain(), "..", "..", "substrate"), ["src/", "pyproject.toml"]),
  };
}

function openTrace() {
  // The commits first: buildCommits runs git, and nothing may be written between the folder and
  // APP_BOOTED.
  const commits = buildCommits();
  trace.opened = true;
  try {
    const root = path.join(app.getPath("logs"), "traces");
    fs.mkdirSync(root, { recursive: true });
    trace.dir = path.join(root, BOOT_ID);
    fs.mkdirSync(trace.dir, { recursive: true });
  } catch (err) {
    trace.dir = null;
    trace.lost += trace.held.length;
    process.stderr.write("[electron] trace folder not created: " + (err as Error).message + "; " + trace.held.length + " held record(s) not written\n");
    trace.held = [];
    return;
  }
  traceEmit(Signal.APP_BOOTED, {
    app_version: app.getVersion(), app_commit: commits.app_commit, kernel_commit: commits.kernel_commit,
    vocab_version: VOCAB_VERSION, packaged: app.isPackaged, home_kind: process.env.SUBSTRATE_HOME ? AppBootedHomeKind.ENV : AppBootedHomeKind.DEFAULT,
    gate_isolated: GATE_ISOLATED,
    // v0.68: which install wrote this trace (its identity record's name, or "Substrate Dev").
    app_name: app.getName(),
  });
  traceEmit(Signal.TRACE_OPENED, { process: TraceOpenedProcess.MAIN });
  const held = trace.held;
  trace.held = [];
  for (const entry of held) writeMainRecord(entry.tag, entry.payload, entry.windowId, entry.wall);
  checkLastBoot(path.dirname(trace.dir));
  process.stderr.write("[electron] trace: " + trace.dir + "\n");
}

// S2 (vocabulary v0.24, P-0.24-S2-NEXT-BOOT): APP_QUIT_COMPLETED is main's last record of a boot.
// main's writer refuses records after it (mainRecord), so the rule breaks only when a boot ends
// without it, killed or crashed, and that boot cannot say so. One app runs per machine (the
// single-instance lock), so when this boot opens its trace the boot before it in the same folder has
// ended: read the end of its main.jsonl and report a missing closing record here.
const S2_TAIL_BYTES = 64 * 1024;
function checkLastBoot(root: string) {
  let prior: string | undefined;
  try {
    prior = fs.readdirSync(root).filter((n) => n !== BOOT_ID && /^\d{8}-\d{6}-[0-9a-f]+$/.test(n)).sort().pop();
  } catch { return; }
  if (!prior) return;
  let last: Record<string, unknown> | null = null;
  try {
    const fd = fs.openSync(path.join(root, prior, "main.jsonl"), "r");
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, S2_TAIL_BYTES);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      // The last whole line; a line cut short by the kill is not a record.
      for (const line of buf.toString("utf8").split("\n").reverse()) {
        if (!line.trim()) continue;
        try { last = JSON.parse(line) as Record<string, unknown>; break; } catch { continue; }
      }
    } finally { fs.closeSync(fd); }
  } catch { /* no main.jsonl: a boot that never opened its trace wrote no record to close */ return; }
  if (last && last.name === Signal.APP_QUIT_COMPLETED) return;
  mainRecord(Signal.INVARIANT_BROKEN, {
    rule: "S2",
    context: { state: { boot_id: prior, last: last ? { name: last.name, proc_seq: last.proc_seq, wall: last.wall } : null, expected: Signal.APP_QUIT_COMPLETED }, recent: [] },
  });
}

// Faults (vocabulary v0.24, P-0.24-FAULTS). Each hook observes and changes nothing: Node's
// uncaughtExceptionMonitor runs before the default handler, so Electron still shows its dialog; an
// unhandled rejection in Electron main is only a warning (measured on Electron 44, 2026-11-08), read
// here from the warning event, which leaves the printed warning as it was. No message text (E1).
const ERROR_CLASS_RE = /^([A-Z][A-Za-z0-9_]*(?:Error|Exception))\b/;
function errorClass(err: unknown): string {
  if (err instanceof Error) return err.name || err.constructor?.name || "Error";
  return "non-error";
}
// Electron's reasons and process types, as the vocabulary spells them (hyphens and spaces to _).
const asEnum = <E extends string>(values: Record<string, E>, raw: string, fallback: E): E => {
  const v = raw.toLowerCase().replace(/[- ]/g, "_");
  return (Object.values(values) as string[]).includes(v) ? (v as E) : fallback;
};

// A window's records. The window stamps proc_seq and pane_id (sprint 352); main adds the launch and
// window. Until a window stamps its own proc_seq, main numbers what it receives from that window.
function writeWindowRecord(windowId: number | null, record: unknown) {
  const key = "window-" + windowId + ".jsonl";
  const seq = trace.windowSeq.get(key) ?? 0;
  trace.windowSeq.set(key, seq + 1);
  const r: Partial<CheckedRecord> & { proc_seq?: unknown } = record && typeof record === "object" ? record : {};
  const rec = { boot_id: BOOT_ID, process: "window", proc_seq: typeof r.proc_seq === "number" ? r.proc_seq : seq, wall: new Date().toISOString(), window_id: windowId, ...r };
  const wrote = traceWrite(key, rec);
  reportLoss(key, TraceLostProcess.WINDOW, wrote);
  checkRecord(rec as CheckedRecord);
}

// Sprint 489: which install this is. electron/identity.json holds one record per install (sprint
// 488); the build writes the record's name into the packaged package.json as `productName`, and
// Electron's first app.getName() returns it. In source mode package.json has no `productName`
// (its `name` is `substrate-ui-e2e`), and the record is the working install's.
type Identity = { productName: string; appId: string; executableName: string; store: string; scheme: string };
let IDENTITY: Identity;

/** The store this install's server uses: the record's, unless SUBSTRATE_HOME names one. The
 * working install's record is the kernel's default `~/.substrate`, so its server is started as before. */
let STORE_ENV: Record<string, string> = {};

// Sprint 079: --port 0 asks server.py to bind an ephemeral port.
// The bound value comes back as the first stdout line matching
// /^substrate-ui port=(\d+)$/. main() waits up to READBACK_TIMEOUT_MS
// for that line before polling the health endpoint on the parsed port.
const READBACK_TIMEOUT_MS = 5_000;
const HEALTH_TIMEOUT_MS = 15_000;
const HEALTH_POLL_MS = 200;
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


// F2. GUI-launched apps on macOS get launchd's default PATH
// (/usr/bin:/bin:/usr/sbin:/sbin) — not the user's shell PATH. That
// makes `shutil.which("claude" | "codex" | "cursor-agent")` fail from
// server.py and any bash tool the agent runs lose `uv`, `node`, `npm`
// and Homebrew tools. Restore the shell PATH by asking the user's
// login shell for it. Sync call, ~50ms, only runs when the shell
// PATH looks longer than launchd's. Runs BEFORE spawnServer so the
// child inherits it.
// An interactive login shell can print anything from its rc files
// (banners, prompt-plugin notices), so the PATH is bracketed by markers
// and extracted — the method sindresorhus/shell-env uses.
// DISABLE_AUTO_UPDATE stops oh-my-zsh from prompting during the probe.
const PATH_MARK = "__SUBSTRATE_PATH__";
// Sprint 094: the probe starts when main loads and runs while Electron initialises; spawnServer
// awaits it. It used to be a spawnSync inside whenReady that blocked startup ~0.4 s (measured).
function probeShellPath() {
  return new Promise<{ shell: string; path: string | null; why: string }>((resolve) => {
    const shell = process.env.SHELL || "/bin/zsh";
    let out = "";
    let child: ChildProcessByStdio<null, Readable, null>;
    try {
      child = spawn(shell, ["-ilc", `printf '${PATH_MARK}%s${PATH_MARK}' "$PATH"`], {
        env: { ...process.env, DISABLE_AUTO_UPDATE: "true" },
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch (err) { resolve({ shell, path: null, why: (err as Error).message }); return; }
    const timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* gone */ } }, 5_000);
    child.stdout.on("data", (chunk: Buffer) => { out += chunk.toString("utf8"); });
    child.on("error", (err) => { clearTimeout(timer); resolve({ shell, path: null, why: err.message }); });
    child.on("close", (code) => {
      clearTimeout(timer);
      const m = out.match(new RegExp(PATH_MARK + "(.*)" + PATH_MARK));
      resolve({ shell, path: m && m[1] ? m[1] : null, why: "shell exit " + code });
    });
  });
}
let shellPathProbe: ReturnType<typeof probeShellPath>;

async function restoreShellPath() {
  const { shell, path: shellPath, why } = await shellPathProbe;
  if (shellPath && shellPath.length > (process.env.PATH || "").length) {
    process.env.PATH = shellPath;
    log("PATH restored from " + shell + " (" + shellPath.length + " chars)");
  } else {
    log("PATH not restored (" + why + ")");
  }
}

// F7. Route stderr into a per-user log so a Finder-launched app leaves
// a trace when it fails. Path: app.getPath('logs')/substrate.log,
// which resolves to ~/Library/Logs/Substrate/. Runs in packaged mode
// only — source-mode terminals keep their live console AND the
// terminal still receives every line because the wrapper calls the
// original write.
function setupLogFile() {
  if (!app.isPackaged) return null;
  let logsDir, logPath;
  try {
    logsDir = app.getPath("logs");
  } catch (err) {
    process.stderr.write("[electron] setupLogFile: app.getPath('logs') threw: " + (err as Error).message + "\n");
    return null;
  }
  try {
    fs.mkdirSync(logsDir, { recursive: true });
    logPath = path.join(logsDir, "substrate.log");
    const stream = fs.createWriteStream(logPath, { flags: "a" });
    stream.write("\n=== " + new Date().toISOString() + " app boot ===\n");
    const origWrite = process.stderr.write.bind(process.stderr) as (chunk: string | Uint8Array, ...rest: unknown[]) => boolean;
    process.stderr.write = (chunk, ...rest) => {
      try { stream.write(chunk); } catch { /* stream closed */ }
      return origWrite(chunk, ...rest);
    };
    process.stderr.write("[electron] log file: " + logPath + "\n");
    return logPath;
  } catch (err) {
    process.stderr.write("[electron] setupLogFile: mkdir/stream failed at " + logsDir + ": " + (err as Error).message + "\n");
    return null;
  }
}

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

// UI sprint 147: any number of windows share the one backend. Commands act on the focused window,
// or the most recently focused one when none is (a menu click with every window minimised).
let lastFocused: BrowserWindow | null = null;
function currentWindow() {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused) return focused;
  if (lastFocused && !lastFocused.isDestroyed()) return lastFocused;
  return BrowserWindow.getAllWindows()[0] || null;
}
let serverProc: ChildProcessByStdio<null, Readable, Readable> | null = null;
let serverPort: number | null = null;
let stdoutBuf = "";
let serverLineBuf = "";
// Sprint 081 — buffered-pending dispatch for deep-links that fire
// before the renderer is ready. Reuses the pattern of the 2026-09-12 bridge
// (_deprecated/electron-bridge-2026-09-12/main.js). A window joins readyWindows on did-finish-load;
// pending deep-links flush in order to the first window that loads.
let readyWindows: WeakSet<WeakKey>;
const pendingDeepLinks: string[] = [];

function log(...args: unknown[]) { process.stderr.write("[electron] " + args.join(" ") + "\n"); }

// Set from serverProc's "exit" event. ChildProcess.killed only turns
// true when ChildProcess.kill() is used; the group kill below uses
// process.kill(-pid), so `killed` never reflects a real exit.
let serverExited = false;
// Set when main itself stops the server (quit, a failed startup): SERVER_EXITED.expected.
let serverStopRequested = false;
let serverSpawnedAt = 0;

function killServerGroup() {
  if (!serverProc || serverExited || !serverProc.pid) return;
  serverStopRequested = true;
  const pid = serverProc.pid;
  try {
    // Negative pid targets the process group. detached: true at
    // spawn made this child the group leader; uv run python + its
    // python child come down together. Matches the pattern at
    // harness/shakeout/lib/server.ts:22-45.
    process.kill(-pid, "SIGTERM");
    setTimeout(() => {
      if (!serverExited) {
        log("server still running " + KILL_GRACE_MS + "ms after SIGTERM; SIGKILL");
        try { process.kill(-pid, "SIGKILL"); } catch { /* already gone */ }
      }
    }, KILL_GRACE_MS);
  } catch { /* already gone */ }
}

function spawnServer() {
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
    const resDir = process.resourcesPath;
    exe = path.join(resDir, "python", "bin", "python3");
    // F10: python3 is a symlink into Contents/Frameworks/python-native; Python resolves its home
    // from the real file's location, so name the home (the stdlib lives in Resources/python).
    pythonHome = path.join(resDir, "python");
    args = [path.join(resDir, "app.asar.unpacked", "server.py"), "--port", "0"];
    cwd = resDir;
  } else {
    exe = "uv";
    args = ["run", "python", sourceServerPath(), "--port", "0"];
    cwd = sourceSubstrateRoot();
  }
  log("spawning server: " + exe + " " + args.join(" ") + " (cwd=" + cwd + ")");
  // A new server process counts its trace losses from zero.
  trace.serverLost = 0;
  serverLineBuf = "";
  serverProc = spawn(exe, args, {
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
      ...STORE_ENV,
      // The trace (item 2): the server writes server.jsonl into this launch's folder.
      SUBSTRATE_BOOT_ID: BOOT_ID,
      ...(trace.dir ? { SUBSTRATE_TRACE_DIR: trace.dir } : {}),
      ...(pythonHome ? { PYTHONHOME: pythonHome } : {}),
    },
  });
  serverSpawnedAt = Date.now();
  // A spawn that fails has no pid (its "error" event follows); there is then no server to name.
  if (typeof serverProc.pid === "number") traceEmit(Signal.SERVER_SPAWNED, { pid: serverProc.pid, packaged: app.isPackaged });
  serverProc.stdout.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    // Every line of the server's stdout is labelled, not every chunk: one chunk can hold several lines (the
    // trace-loss report and the boot-scan line land together under SUBSTRATE_SERVER_TRACE_CAP), and a reader
    // matching "[server] <line>" must find each of them. A line split across chunks is labelled once, at its start.
    process.stderr.write(text.replace(/(^|\n)(?=.)/g, (_m: string, nl: string) => (nl === "\n" || serverLineBuf === "" ? nl + "[server] " : nl)));
    // The server's trace losses (daemon/trace.py _Trace): each report is its running total; main writes
    // the difference to main.jsonl as TRACE_LOST (process server) and counts it on APP_QUIT_COMPLETED.
    serverLineBuf += text;
    const lines = serverLineBuf.split("\n");
    serverLineBuf = lines.pop() as string;
    for (const line of lines) {
      const m = SERVER_LOSS_RE.exec(line);
      if (!m) continue;
      const total = Number(m[1]);
      if (total <= trace.serverLost) continue;
      const count = total - trace.serverLost;
      trace.serverLost = total;
      trace.lost += count;
      traceEmit(Signal.TRACE_LOST, { process: TraceLostProcess.SERVER, count });
    }
    if (serverPort === null) {
      stdoutBuf += text;
      const match = stdoutBuf.match(PORT_READBACK_RE);
      if (match) {
        serverPort = Number(match[1]);
        traceEmit(Signal.SERVER_BOUND, { port: serverPort, ms: Date.now() - serverSpawnedAt });
      }
    }
  });
  // The end of the server's stderr, for SERVER_EXITED.error_type (v0.24): a server that dies prints
  // its traceback last, and a crash before its trace opened (an import that fails) leaves no other cause.
  let stderrTail = "";
  serverProc.stderr.on("data", (chunk: Buffer) => {
    process.stderr.write("[server-stderr] " + chunk.toString("utf8"));
    stderrTail = (stderrTail + chunk.toString()).slice(-4096);
  });
  serverProc.on("exit", (code, signal) => {
    serverExited = true;
    trace.serverExitCode = code;
    const lastLine = stderrTail.split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? "";
    const died = /^(?:[A-Za-z_][\w.]*\.)?([A-Z]\w*(?:Error|Exception|Interrupt|Exit))(?::|$)/.exec(lastLine);
    // expected false is the incident: the backend stopped while the app still needed it.
    traceEmit(Signal.SERVER_EXITED, { code: code ?? null, signal: signal ?? null, expected: serverStopRequested, ...(died ? { error_type: died[1] } : {}) });
    log("server exited code=" + code + " signal=" + signal);
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send("server:dead", { code, signal });
    // UI sprint 102: the backend died while the app was in use (not quitting, not starting).
    // Nothing listened for `server:dead`, so the window sat with dead streams and failing turns
    // and no word why. Say so, and offer the two ways out.
    if (serverUp && !quitAfterServer) void onBackendDied(code, signal);
  });
}

function waitForPortReadback(deadline: number) {
  return new Promise<number>((resolve, reject) => {
    const tick = () => {
      if (serverPort !== null) resolve(serverPort);
      else if (Date.now() > deadline) reject(new Error("port readback timed out after " + READBACK_TIMEOUT_MS + "ms"));
      else setTimeout(tick, 50);
    };
    tick();
  });
}

function pollHealth(port: number, deadline: number) {
  return new Promise<void>((resolve, reject) => {
    const attempt = () => {
      const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 500 }, (res) => {
        res.resume();
        if (res.statusCode === 200) resolve();
        else retry();
      });
      req.on("error", retry);
      req.on("timeout", () => { req.destroy(); retry(); });
    };
    const retry = () => {
      if (Date.now() > deadline) reject(new Error("server health-check timed out after " + HEALTH_TIMEOUT_MS + "ms"));
      else setTimeout(attempt, HEALTH_POLL_MS);
    };
    attempt();
  });
}

function forwardDeepLink(raw: string) {
  // The window resolves `substrate://` links; an install with its own scheme passes them on in that form.
  const url = String(raw).replace(new RegExp("^" + IDENTITY.scheme + "://", "i"), "substrate://");
  // The kind only: a link's path names a record or session, which the window resolves (E1).
  const kind = /^substrate:\/\/record\//i.test(url) ? DeepLinkReceivedLinkKind.RECORD : /^substrate:\/\/session\//i.test(url) ? DeepLinkReceivedLinkKind.SESSION : DeepLinkReceivedLinkKind.UNKNOWN;
  traceEmit(Signal.DEEP_LINK_RECEIVED, { link_kind: kind });
  const win = currentWindow();
  if (win && readyWindows.has(win)) {
    win.webContents.send("deep-link", url);
  } else {
    pendingDeepLinks.push(url);
  }
}

// Sprint 677 (connection refactor, stage 3): one window host per window. A utility process main forks when it
// creates the window and kills when the window closes (design paper r5, "Two kinds of host process"). The
// window does not talk to it yet: cards 679 and 681 give each pane a port to it. It inherits the environment
// the daemon's child gets (`process.env` and STORE_ENV), so a host that reaches the daemon's store later reads
// the same one. `serviceName` carries the window's id, so `ps`, `app.getAppMetrics` and `child-process-gone`
// name the window a host belongs to.
const windowHostEntry = () => path.join(distMain(), "window_host", "main.js");
/** How long quit, and the backend-died path, wait for the hosts' exits before going on without them. */
const WINDOW_HOST_EXIT_WAIT_MS = 5_000;
type WindowHost = { proc: Electron.UtilityProcess; pid: number | null; stopReason: WindowHostStoppedReason | null; exited: Promise<void>; onSpawn: Array<() => void> };
const windowHosts = new Map<number, WindowHost>();
/** Every host that has not yet exited, a host main stopped included: quit waits for these. */
const liveWindowHosts = new Set<WindowHost>();

// Complexity (18 in the exit listener) is held in eslint-suppressions.json by sprint 711, which changes no behaviour: the listener is
// the host's whole lifecycle end (stop record, restart, links) and is graded by the Electron gates (`gate:host-isolation`), not by a unit test.
function forkWindowHost(windowId: number, reason: WindowHostStartedReason) {
  const proc = utilityProcess.fork(windowHostEntry(), [], { serviceName: "window-host-" + windowId, env: { ...process.env, ...STORE_ENV } });
  const host: WindowHost = { proc, pid: null, stopReason: null, exited: Promise.resolve(), onSpawn: [] };
  host.exited = new Promise<void>((resolve) => {
    proc.once("exit", (code) => {
      liveWindowHosts.delete(host);
      host.onSpawn.length = 0;
      if (windowHosts.get(windowId) === host) windowHosts.delete(windowId);
      // A host that never spawned has no pid and no WINDOW_HOST_STARTED to pair with.
      if (host.pid !== null) {
        // main's own stop names its cause; a host that ends on its own is `exited` on code 0, else `crashed`.
        const why = host.stopReason ?? (code === 0 ? WindowHostStoppedReason.EXITED : WindowHostStoppedReason.CRASHED);
        traceEmit(Signal.WINDOW_HOST_STOPPED, { window_id: windowId, pid: host.pid, reason: why }, windowId);
      }
      // Sprint 682: a host that ends on its own while its window lives is replaced, for that window only.
      const win = windows.get(windowId);
      const restart = host.stopReason === null && !quitNoted && !!win && !win.isDestroyed() && mayRestartHost("window " + windowId);
      const panes = restart ? [...(windowLinks.get(windowId)?.panes ?? [])].filter(([, link]) => link.host === host).map(([pane]) => pane) : [];
      const hadWindowLink = restart && windowLinks.get(windowId)?.window?.host === host;
      closeHostLinks(host, restart ? PortClosedReason.HOST_RESTARTED : PortClosedReason.HOST_STOPPED);
      if (restart && win) restartWindowHost(win, panes, hadWindowLink);
      resolve();
    });
  });
  proc.on("spawn", () => {
    if (typeof proc.pid !== "number") return;
    host.pid = proc.pid;
    traceEmit(Signal.WINDOW_HOST_STARTED, { window_id: windowId, pid: proc.pid, reason }, windowId);
    for (const post of host.onSpawn.splice(0)) post();
  });
  proc.on("error", (type, location) => log("window host " + windowId + " error: " + type + " at " + location));
  proc.on("message", (message: unknown) => noteHostReport(windowId, host, message));
  windowHosts.set(windowId, host);
  liveWindowHosts.add(host);
}

/** How long main waits for a host's report of what it held before it kills the host without one. */
const WINDOW_HOST_RELEASE_WAIT_MS = 1_000;

/** Ends one window's host, naming why. A host already stopping keeps its first reason. Sprint 697: main asks the host to release
 *  what it holds first (`release`); the host aborts each request and stream and answers `held_at_stop` with what it ended, main
 *  writes REQUEST_CANCELLED (window_closed) for each, then kills the process. A host that has not spawned, or does not answer in
 *  WINDOW_HOST_RELEASE_WAIT_MS, is killed without a report. */
function stopWindowHost(windowId: number, reason: WindowHostStoppedReason) {
  const host = windowHosts.get(windowId);
  if (!host || host.stopReason !== null) return;
  host.stopReason = reason;
  if (host.pid === null) { host.proc.kill(); return; }
  host.proc.postMessage({ type: "release" });
  setTimeout(() => { host.proc.kill(); }, WINDOW_HOST_RELEASE_WAIT_MS).unref();
}

/** The requests a window's host cancelled that no page was left to hear, by window: held until main knows whether the window
 *  closed. A page that navigated (a reload) closes its ports as a closed window's do; its window lives, and these are dropped when
 *  the new page has loaded. A window that closes writes them (`flushHeldRequests`). */
const unheardRequests = new Map<number, Array<{ id: string; family: string }>>();

function heldItems(message: { items?: unknown }): Array<{ id: string; family: string }> {
  if (!Array.isArray(message.items)) return [];
  const items: Array<{ id: string; family: string }> = [];
  for (const item of message.items as unknown[]) {
    const entry = item as { id?: unknown; family?: unknown } | null;
    if (entry && typeof entry.id === "string" && typeof entry.family === "string") items.push({ id: entry.id, family: entry.family });
  }
  return items;
}

/** One REQUEST_CANCELLED (window_closed) for each request, by the window's id. */
function writeWindowClosed(windowId: number, items: Array<{ id: string; family: string }>) {
  for (const item of items) {
    traceEmit(Signal.REQUEST_CANCELLED, {
      window_id: windowId,
      route_family: asEnum(RequestCancelledRouteFamily, item.family, RequestCancelledRouteFamily.OTHER),
      reason: RequestCancelledReason.WINDOW_CLOSED,
    }, windowId);
  }
}

/** The window closed: what its host cancelled when the page's ports died is written now. */
function flushHeldRequests(windowId: number) {
  const items = unheardRequests.get(windowId) ?? [];
  unheardRequests.delete(windowId);
  writeWindowClosed(windowId, items);
}

/** A message from a window's host (sprint 697). `held_unheard`: its ports closed with no handshake and it cancelled these; written
 *  now if the window is already closed, else held until the window closes or its new page loads. `held_at_stop`: main asked the host
 *  to release what it holds as it stops; written now, with whatever was held for the window, and the host is killed. */
function noteHostReport(windowId: number, host: WindowHost, message: unknown) {
  const m = message as { type?: unknown; items?: unknown } | null;
  if (!m || typeof m !== "object") return;
  if (m.type === "held_unheard") {
    const items = heldItems(m);
    if (!windows.has(windowId)) writeWindowClosed(windowId, items);
    else unheardRequests.set(windowId, [...(unheardRequests.get(windowId) ?? []), ...items]);
  } else if (m.type === "held_at_stop") {
    flushHeldRequests(windowId);
    writeWindowClosed(windowId, heldItems(m));
    if (host.stopReason !== null) host.proc.kill();
  }
}

/** Sprint 682: the most restarts one host (a window's, or the service host) gets inside one minute. A host that dies at
 *  once on each start would otherwise be forked as fast as it dies; past the bound main logs it and leaves the host
 *  stopped, and the pane that cannot reach it keeps drawing STREAM_RECONNECTING. */
const HOST_RESTART_LIMIT = 5;
const HOST_RESTART_WINDOW_MS = 60_000;
const hostRestartAt = new Map<string, number[]>();
function mayRestartHost(who: string): boolean {
  const now = Date.now();
  const recent = (hostRestartAt.get(who) ?? []).filter((at) => now - at < HOST_RESTART_WINDOW_MS);
  if (recent.length >= HOST_RESTART_LIMIT) {
    hostRestartAt.set(who, recent);
    log(who + " host ended " + (recent.length + 1) + " times in " + HOST_RESTART_WINDOW_MS / 1000 + " s; not restarted");
    return false;
  }
  recent.push(now);
  hostRestartAt.set(who, recent);
  return true;
}

/** Sprint 682: a window's host ended on its own. Main forks a new one for that window only and posts a new port to each
 *  pane that had one (the pane registry asked once; `windowLinks` holds which panes are linked). The page's end of each
 *  old port closed with the host, and its client takes the new one (`web/transport/pane_port_client.ts`). */
function restartWindowHost(win: BrowserWindow, panes: number[], hadWindowLink: boolean) {
  forkWindowHost(win.id, WindowHostStartedReason.RESTARTED);
  openHostLink(win.id, PortOpenedReason.HOST_RESTARTED);
  // Sprint 689: the window's own link is re-posted too, if it had one. A window whose page has not loaded yet gets its
  // link at `did-finish-load`, from the new host.
  if (hadWindowLink) openWindowLink(win, PortOpenedReason.HOST_RESTARTED);
  for (const pane of panes) openPaneLink(win, pane, PortOpenedReason.HOST_RESTARTED);
}

/** Sprint 682: the service host ended on its own. Main forks a new one and posts a new service port to each window
 *  that had one. A window whose page has not loaded yet gets its port at `did-finish-load`, from the new host. */
function restartServiceHost(windowIds: number[], hostLinkIds: number[]) {
  forkServiceHost(ServiceHostStartedReason.RESTARTED);
  // Sprint 712: each window's window host gets a new link to the new service host.
  for (const windowId of hostLinkIds) openHostLink(windowId, PortOpenedReason.HOST_RESTARTED);
  for (const windowId of windowIds) {
    const win = windows.get(windowId);
    if (win && !win.isDestroyed()) openServiceLink(win, PortOpenedReason.HOST_RESTARTED);
  }
}

/** Resolves once every live host has exited, or after `timeoutMs`. */
function windowHostsGone(timeoutMs: number) {
  const pending = [...liveWindowHosts].map((host) => host.exited);
  if (pending.length === 0) return Promise.resolve();
  return Promise.race([Promise.all(pending).then(() => undefined), new Promise<void>((r) => setTimeout(r, timeoutMs))]);
}

// Sprint 678 (stage 3): the one service host. A utility process main forks once when the app is ready, before the
// first window, and ends at quit after the window hosts (design paper r5, "Two kinds of host process"). Nothing
// moves into it yet; later cards give it the files, ptys, discovery, liveness and trace. It inherits the same
// environment the window hosts get. `serviceName` is distinct from the window hosts', so `child-process-gone`
// names the service host.
const serviceHostEntry = () => path.join(distMain(), "service_host", "main.js");
type ServiceHost = { proc: Electron.UtilityProcess; pid: number | null; stopReason: ServiceHostStoppedReason | null; exited: Promise<void>; onSpawn: Array<() => void> };
/** The service host until it exits; quit waits for it. */
let serviceHost: ServiceHost | null = null;

function forkServiceHost(reason: ServiceHostStartedReason) {
  const proc = utilityProcess.fork(serviceHostEntry(), [], { serviceName: "service-host", env: { ...process.env, ...STORE_ENV } });
  const host: ServiceHost = { proc, pid: null, stopReason: null, exited: Promise.resolve(), onSpawn: [] };
  host.exited = new Promise<void>((resolve) => {
    proc.once("exit", (code) => {
      host.onSpawn.length = 0;
      if (serviceHost === host) serviceHost = null;
      // A host that never spawned has no pid and no SERVICE_HOST_STARTED to pair with.
      if (host.pid !== null) {
        // main's own stop names its cause; a host that ends on its own is `exited` on code 0, else `crashed`.
        const why = host.stopReason ?? (code === 0 ? ServiceHostStoppedReason.EXITED : ServiceHostStoppedReason.CRASHED);
        traceEmit(Signal.SERVICE_HOST_STOPPED, { pid: host.pid, reason: why });
      }
      // Sprint 682: a service host that ends on its own is replaced, and every window that had a service port gets a new one.
      const restart = host.stopReason === null && !quitNoted && mayRestartHost("service");
      const linked = restart ? windowsLinkedToService(host) : { service: [], host: [] };
      closeHostLinks(host, restart ? PortClosedReason.HOST_RESTARTED : PortClosedReason.HOST_STOPPED);
      if (restart) restartServiceHost(linked.service, linked.host);
      resolve();
    });
  });
  proc.on("spawn", () => {
    if (typeof proc.pid !== "number") return;
    host.pid = proc.pid;
    traceEmit(Signal.SERVICE_HOST_STARTED, { pid: proc.pid, reason });
    for (const post of host.onSpawn.splice(0)) post();
  });
  proc.on("error", (type, location) => log("service host error: " + type + " at " + location));
  proc.on("message", noteServiceReport);
  serviceHost = host;
}

/** The windows that hold a link to this service host: the page's service port, and (sprint 712) the window host's file link. */
function windowsLinkedToService(host: ServiceHost): { service: number[]; host: number[] } {
  const all = [...windowLinks];
  return {
    service: all.filter(([, links]) => links.service?.host === host).map(([windowId]) => windowId),
    host: all.filter(([, links]) => links.host?.serviceHost === host).map(([windowId]) => windowId),
  };
}

/** A message from the service host (sprints 712 to 717): `{ type: "trace", window, name, payload }`, a tag the file service reports for main to
 *  write until the trace moves to the service host (stage 8). Only the tags of the watch, of the read group, of the listing group, of the diff group, of the search group and of the write group are written,
 *  each from a payload checked field by field, for a window main created; anything else is dropped. */
function noteServiceReport(message: unknown) {
  const m = message as { type?: unknown; window?: unknown; name?: unknown; payload?: unknown } | null;
  if (!m || m.type !== "trace" || typeof m.window !== "number") return;
  const p = (m.payload ?? {}) as Record<string, unknown>;
  if (typeof p.session_id !== "string") return;
  if (m.name === Signal.FILES_WATCH_OPENED) writeWatchOpened(m.window, p.session_id, p.files, p.truncated);
  else if (m.name === Signal.FILES_WATCH_CLOSED && typeof p.change_events === "number") {
    traceEmit(Signal.FILES_WATCH_CLOSED, { session_id: p.session_id, change_events: p.change_events }, m.window);
  } else {
    writeFileRead(m.name, m.window, p.session_id, p);
    writeFileListing(m.name, m.window, p.session_id, p);
    writeDiffRead(m.name, m.window, p.session_id, p);
    writeFileSearch(m.name, m.window, p.session_id, p);
    writeFileWritten(m.name, m.window, p.session_id, p);
  }
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isFileReadEncoding = (value: unknown): value is FileReadEncoding => Object.values<unknown>(FileReadEncoding).includes(value);

/** The tags of the read group (sprint 713), as the daemon wrote them: FILE_READ (bytes, encoding), FILE_LINES_READ (from, count) and
 *  FILE_BYTES_READ (offset, length); a payload that is not exactly that is dropped. */
function writeFileRead(name: unknown, windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (name === Signal.FILE_READ && isCount(p.bytes) && isFileReadEncoding(p.encoding)) traceEmit(Signal.FILE_READ, { session_id: sessionId, bytes: p.bytes, encoding: p.encoding }, windowId);
  else if (name === Signal.FILE_LINES_READ && isCount(p.from) && isCount(p.count)) traceEmit(Signal.FILE_LINES_READ, { session_id: sessionId, from: p.from, count: p.count }, windowId);
  else if (name === Signal.FILE_BYTES_READ && isCount(p.offset) && isCount(p.length)) traceEmit(Signal.FILE_BYTES_READ, { session_id: sessionId, offset: p.offset, length: p.length }, windowId);
}

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";

/** The tags of the listing group (sprint 714), as the daemon wrote them: FILES_LISTED (entries), FILES_LISTED_ALL (files, truncated, unreadable) and
 *  FILES_FOUND (fuzzy, name_length, files, folders, truncated, unreadable); a payload that is not exactly that is dropped. */
function writeFileListing(name: unknown, windowId: number, sessionId: string, p: Record<string, unknown>) {
  switch (name) {
    case Signal.FILES_LISTED: writeFilesListed(windowId, sessionId, p); break;
    case Signal.FILES_LISTED_ALL: writeFilesListedAll(windowId, sessionId, p); break;
    case Signal.FILES_FOUND: writeFilesFound(windowId, sessionId, p); break;
  }
}

function writeFilesListed(windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (isCount(p.entries)) traceEmit(Signal.FILES_LISTED, { session_id: sessionId, entries: p.entries }, windowId);
}

function writeFilesListedAll(windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (isCount(p.files) && isFlag(p.truncated) && isCount(p.unreadable)) traceEmit(Signal.FILES_LISTED_ALL, { session_id: sessionId, files: p.files, truncated: p.truncated, unreadable: p.unreadable }, windowId);
}

function writeFilesFound(windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (!isFlag(p.fuzzy) || !isFlag(p.truncated) || !isCount(p.name_length) || !isCount(p.files) || !isCount(p.folders) || !isCount(p.unreadable)) return;
  traceEmit(Signal.FILES_FOUND, { session_id: sessionId, fuzzy: p.fuzzy, name_length: p.name_length, files: p.files, folders: p.folders, truncated: p.truncated, unreadable: p.unreadable }, windowId);
}

const isDiffReadBase = (value: unknown): value is DiffReadBase => Object.values<unknown>(DiffReadBase).includes(value);

/** The one optional count a DIFF_READ carries: `hunks` for one file's read, `repositories` for a plain workspace's whole read, neither for any other whole
 *  read. Null for a payload that carries both, or a count that is not a count. */
function diffReadExtra(p: Record<string, unknown>): { hunks?: number; repositories?: number } | null {
  const { hunks, repositories } = p;
  if (hunks !== undefined && repositories !== undefined) return null;
  if (hunks !== undefined) return isCount(hunks) ? { hunks } : null;
  if (repositories !== undefined) return isCount(repositories) ? { repositories } : null;
  return {};
}

/** The tag of the diff group (sprint 715), as the daemon wrote it: DIFF_READ (base, files, and the one optional count above); any other payload is dropped. */
function writeDiffRead(name: unknown, windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (name !== Signal.DIFF_READ || !isDiffReadBase(p.base) || !isCount(p.files)) return;
  const extra = diffReadExtra(p);
  if (extra !== null) traceEmit(Signal.DIFF_READ, { session_id: sessionId, base: p.base, files: p.files, ...extra }, windowId);
}

const isSearchFlags = (p: Record<string, unknown>): p is Record<"regex" | "word" | "truncated", boolean> => isFlag(p.regex) && isFlag(p.word) && isFlag(p.truncated);
const isSearchCounts = (p: Record<string, unknown>): p is Record<"files" | "lines" | "matches" | "buffers" | "unreadable" | "names", number> =>
  isCount(p.files) && isCount(p.lines) && isCount(p.matches) && isCount(p.buffers) && isCount(p.unreadable) && isCount(p.names);
const isReplaceScope = (value: unknown): value is FilesReplacePreparedScope => Object.values<unknown>(FilesReplacePreparedScope).includes(value);

/** The tags of the search group (sprint 716), as the daemon wrote them: FILES_SEARCHED (regex, word, truncated and the counts files, lines, matches, buffers,
 *  unreadable, names) and FILES_REPLACE_PREPARED (scope, files, replaced); a payload that is not exactly that is dropped. */
function writeFileSearch(name: unknown, windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (name === Signal.FILES_SEARCHED && isSearchFlags(p) && isSearchCounts(p)) {
    traceEmit(Signal.FILES_SEARCHED, { session_id: sessionId, regex: p.regex, word: p.word, files: p.files, lines: p.lines, matches: p.matches, truncated: p.truncated, buffers: p.buffers, unreadable: p.unreadable, names: p.names }, windowId);
  } else if (name === Signal.FILES_REPLACE_PREPARED && isReplaceScope(p.scope) && isCount(p.files) && isCount(p.replaced)) {
    traceEmit(Signal.FILES_REPLACE_PREPARED, { session_id: sessionId, scope: p.scope, files: p.files, replaced: p.replaced }, windowId);
  }
}

const isFileWrittenWritten = (value: unknown): value is FileWrittenWritten => Object.values<unknown>(FileWrittenWritten).includes(value);
const isFileWrittenEncoding = (value: unknown): value is FileWrittenEncoding => Object.values<unknown>(FileWrittenEncoding).includes(value);

/** The tag of the write group (sprint 717), as the daemon wrote it: FILE_WRITTEN (bytes, created, written, seq, encoding); a payload that is not exactly that is dropped.
 *  `seq` is a whole number or null (null for an edit the record did not take, or one a running turn took). */
function writeFileWritten(name: unknown, windowId: number, sessionId: string, p: Record<string, unknown>) {
  if (name !== Signal.FILE_WRITTEN || !isCount(p.bytes) || !isFlag(p.created) || !isFileWrittenWritten(p.written) || !isFileWrittenEncoding(p.encoding)) return;
  if (p.seq !== null && !isCount(p.seq)) return;
  traceEmit(Signal.FILE_WRITTEN, { session_id: sessionId, bytes: p.bytes, created: p.created, written: p.written, seq: p.seq, encoding: p.encoding }, windowId);
}

function writeWatchOpened(windowId: number, sessionId: string, files: unknown, truncated: unknown) {
  if (typeof files === "number" && typeof truncated === "boolean") traceEmit(Signal.FILES_WATCH_OPENED, { session_id: sessionId, files, truncated }, windowId);
}

/** Ends the service host, naming why. A host already stopping keeps its first reason. */
function stopServiceHost(reason: ServiceHostStoppedReason) {
  if (!serviceHost || serviceHost.stopReason !== null) return;
  serviceHost.stopReason = reason;
  serviceHost.proc.kill();
}

/** Resolves once the service host has exited, or after `timeoutMs`. */
function serviceHostGone(timeoutMs: number) {
  if (!serviceHost) return Promise.resolve();
  return Promise.race([serviceHost.exited, new Promise<void>((r) => setTimeout(r, timeoutMs))]);
}

/** Ends every host, the service host after the window hosts, and waits for each exit within its own bound. */
async function stopAllHosts() {
  for (const windowId of [...windowHosts.keys()]) stopWindowHost(windowId, WindowHostStoppedReason.APP_QUIT);
  await windowHostsGone(WINDOW_HOST_EXIT_WAIT_MS);
  stopServiceHost(ServiceHostStoppedReason.APP_QUIT);
  await serviceHostGone(WINDOW_HOST_EXIT_WAIT_MS);
}

// Sprint 679 (stage 3): a port per link. A pane's page talks to its window's host over one MessagePort, and each
// window to the service host over another. Main makes the channel, posts one end to the host with
// `postMessage(msg, [port])` and the other to the window with `webContents.postMessage`, then relays nothing: the
// ports carry the traffic (design paper r5, "Ports"). The preload hands the window's end to the page. The shape is
// the prototype's (process/planning/2026-12-04-connection-architecture-refactor/prototype/main.cjs, `linkPane` and
// `linkService`, measured in RESULTS.md section 6).
//
// Which windows get a port. Electron's checklist item 17 asks that an IPC message's sender be checked
// (REVIEW-2026-12-04-electron-security-checklist.md, item 17). A port goes only to a window main created: the
// message that asks for it must come from a `webContents` in `windows`, the table createWindow fills, and from
// that window's main frame, at the app's own origin (`senderWindow`). A page that main did not create, or a frame
// inside one, is given nothing.
//
// How main learns of a pane (card 685). The page's pane registry asks for it: `native.paneLink(paneId, op)`, sent on
// its own channel, `native:pane-link`, where it opens or closes a pane (`web/controller/binding/pane_registry.ts`). Card 679 read
// PANE_OPENED and PANE_CLOSED off the window's trace instead, which made observation records a control channel: a
// change to how a pane's signals are written, batched or sampled would have broken its port. A signal reports what
// happened and does not cause it (sdd-kit-3 foundations/02, "Signal Is Not Log"), so the trace records are written
// as before and nothing acts on them.
//
// Ends. The host's end closes when the page's end does: the host's `close` event is its signal (prototype section
// 3), and a page that is gone closes its ends. Main cannot close an end it has posted, so PORT_CLOSED records that
// main's table dropped the link, for the reason named; the page closes its end when its pane or page goes.
const HOST_PORT_CHANNEL = "host-port";
/** A window holds at most 8 panes (web/app/derive/panes.ts MAX_PANES). Eight times that is the most links one
 *  window's messages can make main keep, so a page that sends `open` for ids it never opens cannot grow
 *  main's table or its channels without bound. */
const MAX_PANE_LINKS_PER_WINDOW = 64;
/** Windows main created, by BrowserWindow id: createWindow adds each, and its `closed` removes it. */
const windows = new Map<number, BrowserWindow>();
type PaneLink = { host: WindowHost; posted: boolean };
type ServiceLink = { host: ServiceHost; posted: boolean };
/** Sprint 689: the window's own link to its window host, for requests that belong to the window and to no pane. */
type WindowLevelLink = { host: WindowHost; posted: boolean };
/** Sprint 712: the link between a window's window host and the service host, which carries the window host's file requests (the
 *  watch first). It has no page end and does not end when the page navigates; it ends with either host or with the window. */
type HostLink = { windowHost: WindowHost; serviceHost: ServiceHost; posted: boolean };
type WindowLinks = { panes: Map<number, PaneLink>; service: ServiceLink | null; window: WindowLevelLink | null; host: HostLink | null };
const windowLinks = new Map<number, WindowLinks>();

function linksOf(windowId: number): WindowLinks {
  let links = windowLinks.get(windowId);
  if (!links) { links = { panes: new Map(), service: null, window: null, host: null }; windowLinks.set(windowId, links); }
  return links;
}

/** The window whose page sent this IPC message, when main created it and the message came from its main frame at
 *  the app's own origin; otherwise null. Complexity (11) is held in eslint-suppressions.json by sprint 711: each condition is one
 *  of the checklist's item-17 sender checks. */
function senderWindow(event: Electron.IpcMainEvent): BrowserWindow | null {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed() || windows.get(win.id) !== win || win.webContents !== event.sender) return null;
  const frame = event.senderFrame;
  const main = event.sender.mainFrame;
  if (!frame || frame.processId !== main.processId || frame.routingId !== main.routingId) return null;
  try { return serverPort !== null && new URL(frame.url).origin === "http://127.0.0.1:" + serverPort ? win : null; } catch { return null; }
}

/** True when the window's main frame is showing the app's own page (`http://127.0.0.1:<serverPort>`). A port goes only
 *  to such a page, the origin test `senderWindow` applies to a message a page sends. */
function showsAppPage(win: BrowserWindow): boolean {
  try { return serverPort !== null && new URL(win.webContents.mainFrame.url).origin === "http://127.0.0.1:" + serverPort; } catch { return false; }
}

/** Runs `post` when the host has spawned: at once if it has, else on its `spawn`. A host that exits first drops it. */
function whenSpawned(host: { pid: number | null; onSpawn: Array<() => void> }, post: () => void) {
  if (host.pid !== null) post(); else host.onSpawn.push(post);
}

/** A pane's link to its window's host, made once per pane per page: a second `open` for a linked pane is ignored. */
function openPaneLink(win: BrowserWindow, pane: number, reason: PortOpenedReason = PortOpenedReason.PANE_BOUND) {
  const windowId = win.id;
  const host = windowHosts.get(windowId);
  if (!host || host.stopReason !== null) return;
  const links = linksOf(windowId);
  if (links.panes.has(pane)) return;
  if (links.panes.size >= MAX_PANE_LINKS_PER_WINDOW) { log("window " + windowId + " holds " + links.panes.size + " pane links; pane " + pane + " gets none"); return; }
  const link: PaneLink = { host, posted: false };
  links.panes.set(pane, link);
  whenSpawned(host, () => {
    if (links.panes.get(pane) !== link || win.isDestroyed()) return;
    const channel = new MessageChannelMain();
    try {
      host.proc.postMessage({ type: "pane", pane }, [channel.port1]);
      win.webContents.postMessage(HOST_PORT_CHANNEL, { link: "pane", window: windowId, pane }, [channel.port2]);
    } catch (err) {
      links.panes.delete(pane);
      log("pane link " + windowId + "/" + pane + " not posted: " + (err as Error).message);
      return;
    }
    link.posted = true;
    traceEmit(Signal.PORT_OPENED, { host: PortOpenedHost.WINDOW_HOST, reason, pane_id: pane }, windowId);
  });
}

/** A window's link to the service host, made once per page load, when the page has loaded. */
function openServiceLink(win: BrowserWindow, reason: PortOpenedReason = PortOpenedReason.WINDOW_CREATED) {
  const windowId = win.id;
  const host = serviceHost;
  if (!host || host.stopReason !== null) return;
  const links = linksOf(windowId);
  if (links.service) closeServiceLink(windowId, PortClosedReason.WINDOW_CLOSED);
  const link: ServiceLink = { host, posted: false };
  links.service = link;
  whenSpawned(host, () => {
    if (links.service !== link || win.isDestroyed()) return;
    const channel = new MessageChannelMain();
    try {
      host.proc.postMessage({ type: "window", window: windowId }, [channel.port1]);
      win.webContents.postMessage(HOST_PORT_CHANNEL, { link: "service", window: windowId }, [channel.port2]);
    } catch (err) {
      links.service = null;
      log("service link " + windowId + " not posted: " + (err as Error).message);
      return;
    }
    link.posted = true;
    traceEmit(Signal.PORT_OPENED, { host: PortOpenedHost.SERVICE_HOST, reason, window_id: windowId }, windowId);
  });
}

/** Sprint 689: a window's own link to its window host, made once per page load, when the page has loaded (as the service
 *  link is), and again for a new host when main restarts it. The host serves it with the handler a pane's link has; the
 *  page tells it from a pane's port by its meta, `link: "window"`. It goes only to a window main created, showing the
 *  app's page. */
function openWindowLink(win: BrowserWindow, reason: PortOpenedReason = PortOpenedReason.WINDOW_CREATED) {
  const windowId = win.id;
  if (windows.get(windowId) !== win || win.isDestroyed() || !showsAppPage(win)) return;
  const host = windowHosts.get(windowId);
  if (!host || host.stopReason !== null) return;
  const links = linksOf(windowId);
  if (links.window) closeWindowLevelLink(windowId, PortClosedReason.WINDOW_CLOSED);
  const link: WindowLevelLink = { host, posted: false };
  links.window = link;
  whenSpawned(host, () => {
    if (links.window !== link || win.isDestroyed()) return;
    const channel = new MessageChannelMain();
    try {
      host.proc.postMessage({ type: "window", window: windowId }, [channel.port1]);
      win.webContents.postMessage(HOST_PORT_CHANNEL, { link: "window", window: windowId }, [channel.port2]);
    } catch (err) {
      links.window = null;
      log("window link " + windowId + " not posted: " + (err as Error).message);
      return;
    }
    link.posted = true;
    traceEmit(Signal.PORT_OPENED, { host: PortOpenedHost.WINDOW_HOST, reason, window_id: windowId }, windowId);
  });
}

function closeWindowLevelLink(windowId: number, reason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  const link = links?.window;
  if (!links || !link) return;
  links.window = null;
  if (link.posted) traceEmit(Signal.PORT_CLOSED, { host: PortClosedHost.WINDOW_HOST, reason, window_id: windowId }, windowId);
}

function closePaneLink(windowId: number, pane: number, reason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  const link = links?.panes.get(pane);
  if (!links || !link) return;
  links.panes.delete(pane);
  if (link.posted) traceEmit(Signal.PORT_CLOSED, { host: PortClosedHost.WINDOW_HOST, reason, pane_id: pane }, windowId);
}

function closeServiceLink(windowId: number, reason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  const link = links?.service;
  if (!links || !link) return;
  links.service = null;
  if (link.posted) traceEmit(Signal.PORT_CLOSED, { host: PortClosedHost.SERVICE_HOST, reason, window_id: windowId }, windowId);
}

/** Sprint 712: a window's link between its window host and the service host, made when both hosts have spawned, and again when
 *  either is replaced. One end goes to each host as `{ type: "service_link" }` (the window host) and `{ type: "host_link", window }`
 *  (the service host); no page holds an end, so it is independent of the page's navigations. */
function openHostLink(windowId: number, reason: PortOpenedReason) {
  const windowHost = windowHosts.get(windowId);
  const service = serviceHost;
  if (!windowHost || !service || windowHost.stopReason !== null || service.stopReason !== null) return;
  const links = linksOf(windowId);
  if (links.host) closeHostLink(windowId, PortClosedReason.HOST_RESTARTED);
  const link: HostLink = { windowHost, serviceHost: service, posted: false };
  links.host = link;
  whenSpawned(windowHost, () => whenSpawned(service, () => {
    if (links.host !== link) return;
    const channel = new MessageChannelMain();
    try {
      windowHost.proc.postMessage({ type: "service_link", window: windowId }, [channel.port1]);
      service.proc.postMessage({ type: "host_link", window: windowId }, [channel.port2]);
    } catch (err) {
      links.host = null;
      log("host link " + windowId + " not posted: " + (err as Error).message);
      return;
    }
    link.posted = true;
    traceEmit(Signal.PORT_OPENED, { host: PortOpenedHost.HOST_LINK, reason, window_id: windowId }, windowId);
  }));
}

function closeHostLink(windowId: number, reason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  const link = links?.host;
  if (!links || !link) return;
  links.host = null;
  if (link.posted) traceEmit(Signal.PORT_CLOSED, { host: PortClosedHost.HOST_LINK, reason, window_id: windowId }, windowId);
}

/** Every link of a window ends: its page navigated, or the window closed. */
function closeWindowLinks(windowId: number, paneReason: PortClosedReason, serviceReason: PortClosedReason) {
  const links = windowLinks.get(windowId);
  if (!links) return;
  for (const pane of [...links.panes.keys()]) closePaneLink(windowId, pane, paneReason);
  closeServiceLink(windowId, serviceReason);
  closeWindowLevelLink(windowId, serviceReason);
}

/** A host ended: every link that went to it ends with it, for `reason` (host_restarted when main replaces the host and
 *  posts new ports, host_stopped when it does not). */
function closeHostLinks(host: WindowHost | ServiceHost, reason: PortClosedReason) {
  for (const [windowId, links] of [...windowLinks]) {
    for (const [pane, link] of [...links.panes]) if (link.host === host) closePaneLink(windowId, pane, reason);
    if (links.service && links.service.host === host) closeServiceLink(windowId, reason);
    if (links.window && links.window.host === host) closeWindowLevelLink(windowId, reason);
    if (links.host && hostLinkUses(links.host, host)) closeHostLink(windowId, reason);
  }
}

/** True when `host` is one of the two ends of the window's host link. */
const hostLinkUses = (link: HostLink, host: WindowHost | ServiceHost): boolean => link.windowHost === host || link.serviceHost === host;

// cause: boot, menu (File ▸ New Window) or activate (the Dock with no window open); v0.10.
function createWindow(cause: WindowOpenedCause) {
  trace.windowsOpened += 1;
  // Sprint 088 — the reveal shell breaks below a certain floor. Lock
  // the MINIMUM to a third of the primary display's work area; the
  // user can grow the window from there, never shrink past it. Work
  // area excludes menu bar + dock. Called at window-create time so a
  // fresh monitor arrangement takes effect on next launch.
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const minW = Math.floor(workArea.width / 3);
  const minH = Math.floor(workArea.height / 3);
  // A new window cascades from the focused one, as macOS document windows do.
  const from = currentWindow();
  const at = from ? (([x, y]) => ({ x: x + 22, y: y + 22 }))(from.getPosition()) : {};
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    ...at,
    minWidth: minW,
    minHeight: minH,
    title: "substrate",
    // Sprint 464: a gate's window is made unfocusable and hidden, then shown without the focus. setFocusable(false)
    // after the fact leaves a focused window focused on macOS (Electron: "it does not remove the focus from the
    // window"), and the Architect's dictation reached a gate's code that way.
    ...(GATE_ISOLATED ? { focusable: false, show: false } : {}),
    backgroundColor: "#212327",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 12, y: 13 },
    webPreferences: {
      preload: path.join(distMain(), "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  if (GATE_ISOLATED) { win.setIgnoreMouseEvents(true); win.showInactive(); }
  const windowId = win.id;
  windows.set(windowId, win);
  traceEmit(Signal.WINDOW_OPENED, { cause }, windowId);
  forkWindowHost(windowId, WindowHostStartedReason.CREATED);
  openHostLink(windowId, PortOpenedReason.WINDOW_CREATED);
  win.on("closed", () => {
    traceEmit(Signal.WINDOW_CLOSED, {}, windowId);
    windows.delete(windowId);
    closeWindowLinks(windowId, PortClosedReason.WINDOW_CLOSED, PortClosedReason.WINDOW_CLOSED);
    closeHostLink(windowId, PortClosedReason.WINDOW_CLOSED);
    windowLinks.delete(windowId);
    flushHeldRequests(windowId);
    stopWindowHost(windowId, WindowHostStoppedReason.WINDOW_CLOSED);
  });
  // A page that loads, or reloads, has new ports: the old page's links end when its navigation starts, so the new
  // page's `paneLink` calls link its panes afresh, and its service link is made when it has loaded.
  win.webContents.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) closeWindowLinks(windowId, PortClosedReason.PANE_CLOSED, PortClosedReason.WINDOW_CLOSED);
  });
  // A window's renderer that dies or hangs, and a preload that throws (v0.24, P-0.24-FAULTS): the
  // window cannot write these itself. Listening changes nothing; Electron does what it did before.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises -- Electron ignores a listener's return value, so the dialog flow runs as it always has; a rejection stays unhandled, as before
  win.webContents.on("render-process-gone", async (_e, details) => {
    const reason = asEnum(RendererGoneReason, details.reason, RendererGoneReason.ABNORMAL_EXIT);
    traceEmit(Signal.RENDERER_GONE, { reason, exit_code: details.exitCode }, windowId);
    const lastReopen = lastReopenAt.get(windowId);
    const rapid = lastReopen != null && Date.now() - lastReopen < RAPID_CRASH_GUARD_MS;
    traceEmit(Signal.RENDERER_RECOVERY_OFFERED, {
      reason: asEnum(RendererRecoveryOfferedReason, details.reason, RendererRecoveryOfferedReason.ABNORMAL_EXIT),
      exit_code: details.exitCode, rapid,
    }, windowId);
    const { response } = rapid
      ? await dialog.showMessageBox({
          type: "error",
          title: "This window crashed again",
          message: "This window crashed again",
          detail: "The window terminated unexpectedly (reason: '" + reason + "', code: '" + details.exitCode + "') within " + Math.round(RAPID_CRASH_GUARD_MS / 1000) + " seconds of the last reopen.\n\nReopen without loading the previous sessions?",
          buttons: ["Reopen Empty", "Close"],
          defaultId: 0,
          cancelId: 1,
        })
      : await dialog.showMessageBox({
          type: "error",
          title: "This window terminated unexpectedly",
          message: "This window terminated unexpectedly",
          detail: "The window terminated unexpectedly (reason: '" + reason + "', code: '" + details.exitCode + "').",
          buttons: ["Reopen", "Close"],
          defaultId: 0,
          cancelId: 1,
        });
    if (response === 0) {
      const action = rapid ? RendererRecoveryChosenAction.REOPEN_EMPTY : RendererRecoveryChosenAction.REOPEN;
      traceEmit(Signal.RENDERER_RECOVERY_CHOSEN, { action }, windowId);
      lastReopenAt.set(windowId, Date.now());
      if (rapid) {
        const url = "http://127.0.0.1:" + serverPort + "/?atom-transcript=1&electron=1&no-restore=1";
        setTimeout(() => { if (!win.isDestroyed()) void win.loadURL(url); }, 0);
      } else {
        setTimeout(() => { if (!win.isDestroyed()) win.webContents.reload(); }, 0);
      }
      win.webContents.once("did-finish-load", () => {
        traceEmit(Signal.WINDOW_REOPENED, {}, windowId);
      });
    } else {
      traceEmit(Signal.RENDERER_RECOVERY_CHOSEN, { action: RendererRecoveryChosenAction.CLOSE }, windowId);
      if (!win.isDestroyed()) win.close();
    }
  });
  let unresponsiveAt: number | null = null;
  // Electron repeats unresponsive about every 16 s while a renderer stays hung (measured on Electron 44,
  // 2026-11-08): one record per hang, timed from its first report.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises -- Electron ignores a listener's return value, so the dialog flow runs as it always has; a rejection stays unhandled, as before
  win.on("unresponsive", async () => {
    if (unresponsiveAt !== null) return;
    unresponsiveAt = performance.now();
    traceEmit(Signal.WINDOW_UNRESPONSIVE, {}, windowId);
    if (unresponsiveDialogShown.has(windowId)) return;
    unresponsiveDialogShown.add(windowId);
    const { response } = await dialog.showMessageBox({
      type: "warning",
      title: "This window is not responding",
      message: "This window is not responding",
      detail: "The window stopped responding. It may recover on its own, or it can be reloaded.",
      buttons: ["Reopen", "Keep Waiting", "Close"],
      defaultId: 1,
      cancelId: 1,
    });
    unresponsiveDialogShown.delete(windowId);
    if (response === 0) {
      traceEmit(Signal.RENDERER_RECOVERY_OFFERED, {
        reason: RendererRecoveryOfferedReason.ABNORMAL_EXIT, exit_code: 0, rapid: false,
      }, windowId);
      traceEmit(Signal.RENDERER_RECOVERY_CHOSEN, { action: RendererRecoveryChosenAction.REOPEN }, windowId);
      lastReopenAt.set(windowId, Date.now());
      setTimeout(() => { if (!win.isDestroyed()) win.webContents.reload(); }, 0);
      win.webContents.once("did-finish-load", () => {
        traceEmit(Signal.WINDOW_REOPENED, {}, windowId);
      });
    } else if (response === 2) {
      traceEmit(Signal.RENDERER_RECOVERY_OFFERED, {
        reason: RendererRecoveryOfferedReason.ABNORMAL_EXIT, exit_code: 0, rapid: false,
      }, windowId);
      traceEmit(Signal.RENDERER_RECOVERY_CHOSEN, { action: RendererRecoveryChosenAction.CLOSE }, windowId);
      if (!win.isDestroyed()) win.close();
    }
  });
  win.on("responsive", () => {
    if (unresponsiveAt === null) return;
    traceEmit(Signal.WINDOW_RESPONSIVE, { unresponsive_ms: Math.round(performance.now() - unresponsiveAt) }, windowId);
    unresponsiveAt = null;
  });
  win.webContents.on("preload-error", (_e, preloadPath, error) => {
    traceEmit(Signal.WINDOW_FAULTED, { error_type: errorClass(error), source: WindowFaultedSource.PRELOAD, where: path.basename(preloadPath) }, windowId);
  });
  win.on("focus", () => { lastFocused = win; });
  lastFocused = win;
  win.webContents.on("did-finish-load", () => {
    // The old page's ports died with it; the window lived, so what its host cancelled then has no tag to write (sprint 697).
    unheardRequests.delete(windowId);
    openServiceLink(win);
    openWindowLink(win);
    readyWindows.add(win);
    if (pendingDeepLinks.length > 0) {
      log("flushing " + pendingDeepLinks.length + " buffered deep-link(s)");
      for (const url of pendingDeepLinks) win.webContents.send("deep-link", url);
      pendingDeepLinks.length = 0;
    }
  });
  // Sprint 085b follow-up: route external links to the OS default browser
  // instead of spawning a new Electron window. The AuthPromptCard renders
  // OAuth URLs (codex device page, cursor login page, opencode provider
  // pages) as <a target="_blank">; users already have their vendor logins
  // in Safari/Chrome/Firefox. Anything not on the app's own origin gets
  // shell.openExternal + deny.
  const isExternal = (url: string) => {
    if (!/^https?:\/\//i.test(url)) return false;
    try {
      const app_origin = new URL("http://127.0.0.1:" + serverPort).origin;
      return new URL(url).origin !== app_origin;
    } catch { return true; }
  };
  // Every refusal is NAVIGATION_BLOCKED with the target's kind, never its address (E1).
  const targetKind = (url: string) => (isExternal(url) ? NavigationBlockedTargetKind.EXTERNAL : /^file:/i.test(url) ? NavigationBlockedTargetKind.FILE : NavigationBlockedTargetKind.UNKNOWN);
  win.webContents.setWindowOpenHandler(({ url }) => {
    traceEmit(Signal.NAVIGATION_BLOCKED, { target_kind: targetKind(url) }, windowId);
    if (isExternal(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (isExternal(url)) {
      traceEmit(Signal.NAVIGATION_BLOCKED, { target_kind: NavigationBlockedTargetKind.EXTERNAL }, windowId);
      event.preventDefault(); void shell.openExternal(url);
    }
  });
  void win.loadURL("http://127.0.0.1:" + serverPort + "/?atom-transcript=1&electron=1");
  if (process.env.SUBSTRATE_UI_DEBUG === "1") {
    win.webContents.openDevTools({ mode: "detach" });
  }
  return win;
}

let serverUp = false; // set once the backend answered its health check
let appLogPath: string | null = null;
let singleInstanceLock: boolean;

// The launch's closing record (S2) and the trace files' close. will-quit runs it; so does
// onBackendDied, whose app.exit skips will-quit.
function closeTrace() {
  if (!trace.dir || trace.closed) return;
  // A timing rule whose window passed before the close is written before the closing record (S2).
  readServerRecords();
  writeBroken(checker.tick());
  // Drain the async write queues synchronously so written/lost are final before the closing record,
  // and seal them so no later async drain races the quit-time writes (sprint 532).
  flushTraceSync();
  traceEmit(Signal.APP_QUIT_COMPLETED, {
    server_exit_code: trace.serverExitCode ?? null, windows_opened: trace.windowsOpened,
    signals_written: trace.written, signals_lost: trace.lost,
  });
  // The closing record was enqueued under the seal; write it (and any INVARIANT_BROKEN the checker
  // emitted while checking it) before the fds close.
  flushTraceSync();
  trace.closed = true;
  for (const f of trace.files.values()) { if (f.fd !== null) { try { fs.closeSync(f.fd); } catch { /* closing at exit */ } } }
}

async function onBackendDied(code: number | null, signal: NodeJS.Signals | null) {
  const how = signal ? "was killed (" + signal + ")" : "exited with code " + code;
  const where = appLogPath ? "\n\nLog: " + appLogPath : "\n\nSee the terminal output for the server's error.";
  const { response } = await dialog.showMessageBox({
    type: "error",
    title: "Substrate's backend stopped",
    message: "Substrate's backend stopped",
    detail: "The backend server " + how + ". Sessions and records are on disk; relaunching reopens them." + where,
    buttons: ["Relaunch", "Quit"],
    defaultId: 0,
    cancelId: 1,
  });
  noteQuit(AppQuitRequestedCause.BACKEND_DIED);
  // app.exit closes the windows without will-quit; closing them first puts each WINDOW_CLOSED
  // before the closing record (destroy guarantees "closed").
  for (const win of BrowserWindow.getAllWindows()) { try { win.destroy(); } catch { /* already gone */ } }
  // Each destroyed window ended its host; their WINDOW_HOST_STOPPED records come with the exits, then the service
  // host's SERVICE_HOST_STOPPED, all before the closing record.
  await windowHostsGone(WINDOW_HOST_EXIT_WAIT_MS);
  stopServiceHost(ServiceHostStoppedReason.APP_QUIT);
  await serviceHostGone(WINDOW_HOST_EXIT_WAIT_MS);
  closeTrace();
  if (response === 0) {
    app.relaunch();
  }
  app.exit(0);
}

// Quit waits for the backend. The server's SIGTERM handler ends every
// live session (up to 10 s each) and walks the whole session catalog;
// with ~3000 sessions that outlasts an immediate Electron exit, which
// left the server finishing its shutdown unsupervised after the app
// was gone (packaged smoke, 2026-09-28). Hold the first quit, SIGTERM
// the group, and quit for real once the server exits — or once
// killServerGroup's SIGKILL fallback lands after KILL_GRACE_MS.
let quitAfterServer = false;
// APP_QUIT_REQUESTED, once per launch. Main's own quits name their cause first; any other quit
// (Cmd-Q, the Dock, logout, a test driver) reaches before-quit as "app" (v0.10).
let pendingQuitCause: AppQuitRequestedCause = AppQuitRequestedCause.APP;
let quitNoted = false;
function noteQuit(cause: AppQuitRequestedCause) {
  if (quitNoted) return;
  quitNoted = true;
  traceEmit(Signal.APP_QUIT_REQUESTED, { cause });
}
// Sprints 677 and 678: a quit that is about to proceed ends the window hosts first and waits for their exits, so
// each WINDOW_HOST_STOPPED (reason app_quit, or window_closed for a host whose window already closed) is written
// before the closing record; then it ends the service host, which the windows' hosts may still have been using,
// and waits for its exit, so SERVICE_HOST_STOPPED is written before the closing record too. The wait happens once;
// a host that outlasts its bound does not hold the quit.
let hostsQuitHeld = false;
function holdQuitForHosts(event: Electron.Event) {
  if (hostsQuitHeld || (liveWindowHosts.size === 0 && !serviceHost)) return;
  hostsQuitHeld = true;
  event.preventDefault();
  void stopAllHosts().then(() => app.quit());
}

export function startApplication() {
  TRACE_FILE_CAP = Number(process.env.SUBSTRATE_TRACE_CAP) > 0 ? Number(process.env.SUBSTRATE_TRACE_CAP) : Infinity;
  BOOT_ID = new Date().toISOString().replace(/[-:.]/g, "").replace("T", "-").slice(0, 15) + "-" + Math.random().toString(16).slice(2, 8);
  checker = createChecker();
  serverTail = { offset: 0, rest: Buffer.alloc(0), reading: false };
  setInterval(() => { if (trace.opened && !trace.closed) { readServerRecords(); writeBroken(checker.tick()); } }, 250).unref();
  process.on("uncaughtExceptionMonitor", (err, origin) => {
    traceEmit(Signal.MAIN_FAULTED, { error_type: errorClass(err), source: origin === "unhandledRejection" ? MainFaultedSource.REJECTION : MainFaultedSource.EXCEPTION });
  });
  process.on("warning", (warning) => {
    // Node writes two warnings per rejection; the first carries the reason, the second its advice.
    if (warning.name !== "UnhandledPromiseRejectionWarning" || warning.message.startsWith("Unhandled promise rejection.")) return;
    traceEmit(Signal.MAIN_FAULTED, { error_type: ERROR_CLASS_RE.exec(warning.message)?.[1] ?? "non-error", source: MainFaultedSource.REJECTION });
  });
  app.on("child-process-gone", (_e, details) => {
    traceEmit(Signal.CHILD_PROCESS_GONE, {
      type: asEnum(ChildProcessGoneType, details.type, ChildProcessGoneType.UNKNOWN),
      reason: asEnum(ChildProcessGoneReason, details.reason, ChildProcessGoneReason.ABNORMAL_EXIT),
      exit_code: details.exitCode,
    });
  });
  ipcMain.on("native:signal", (event, record) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    writeWindowRecord(win ? win.id : null, record);
  });
  // Sprint 532: one frame's records, written in order. The window buffers its records and sends
  // them once per animation frame (web/instrumentation/signal_emitter.ts), so the per-record IPC
  // during a streaming flood becomes one send per frame. Each record is stamped, written and
  // checked exactly as a single native:signal, in the order the array holds.
  ipcMain.on("native:signals", (event, records) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const windowId = win ? win.id : null;
    if (!Array.isArray(records)) return;
    for (const record of records) writeWindowRecord(windowId, record);
  });
  const identities = JSON.parse(fs.readFileSync(path.join(distMain(), "..", "electron", "identity.json"), "utf8")) as Record<string, Identity>;
  IDENTITY = Object.values(identities).find((r) => r.productName === app.getName()) ?? identities.substrate;
  // F7. Name the app before any `app.getPath('logs' | 'userData' | ...)` call: the data folder, the
  // single-instance lock and the logs all follow this name (measured, sprint 489), so the paths
  // land under `~/Library/Logs/<name>/`, `~/Library/Application Support/<name>/`. A run that names
  // its own SUBSTRATE_HOME (a gate, `npm run electron`) stays "Substrate Dev".
  app.setName(process.env.SUBSTRATE_HOME ? "Substrate Dev" : IDENTITY.productName);
  STORE_ENV =
    process.env.SUBSTRATE_HOME || IDENTITY.store === ".substrate" ? {} : { SUBSTRATE_HOME: path.join(os.homedir(), IDENTITY.store) };
  // UI sprint 107. A run that names its own SUBSTRATE_HOME (a test gate, `npm run electron`) keeps
  // ALL of its state under that root: logs and the Chromium profile too. On macOS
  // app.getPath('logs') is ~/Library/Logs/<name> regardless of --user-data-dir, so every gate run
  // wrote the real ~/Library/Logs/Substrate Dev/substrate.log, and launchers without
  // --user-data-dir wrote a profile into ~/Library/Application Support/Substrate Dev (Software
  // Engineering at Google, ch. 14: hermetic tests). An explicit --user-data-dir still wins for the
  // profile.
  if (process.env.SUBSTRATE_HOME) {
    let root = path.join(process.env.SUBSTRATE_HOME, "electron");
    try {
      fs.mkdirSync(path.join(root, "profile"), { recursive: true });
    } catch (err) {
      // An unusable SUBSTRATE_HOME (lifecycle gate F7 points it at a file). Throwing here killed
      // the app before the backend could fail and show its dialog; keep the run off the real
      // ~/Library with a temp root it removes at quit, and let the backend report the bad state.
      process.stderr.write("[electron] SUBSTRATE_HOME unusable for app state: " + (err as Error).message + "\n");
      root = fs.mkdtempSync(path.join(os.tmpdir(), "substrate-electron-"));
      fs.mkdirSync(path.join(root, "profile"));
      app.on("will-quit", () => { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best-effort */ } });
    }
    app.setAppLogsPath(path.join(root, "logs"));
    if (!app.commandLine.hasSwitch("user-data-dir")) {
      app.setPath("userData", path.join(root, "profile"));
      app.setPath("sessionData", path.join(root, "profile"));
    }
  }
  shellPathProbe = probeShellPath();
  readyWindows = new WeakSet();
  /** `native:pane-link`: the page asks main to open or close one pane's link. The sender is checked first
   *  (`senderWindow`: a window main created, its main frame, the app's origin), then both arguments: the pane id must be a
   *  non-negative safe integer and `op` one of the two words. Anything else is dropped, with no reply. */
  ipcMain.on("native:pane-link", (event, paneId: unknown, op: unknown) => {
    if (typeof paneId !== "number" || !Number.isSafeInteger(paneId) || paneId < 0) return;
    if (op !== "open" && op !== "close") return;
    const win = senderWindow(event);
    if (!win) return;
    if (op === "open") openPaneLink(win, paneId);
    else closePaneLink(win.id, paneId, PortClosedReason.PANE_CLOSED);
  });
  // Sprint 081 — deep-link protocol handler. Register substrate:// so
  // `open substrate://record/<id>` from anywhere on the system opens
  // the app (or focuses it if already running) and hands the URL to
  // the renderer. macOS delivers via app.on("open-url"); Windows and
  // Linux via app.on("second-instance") on argv. For a shipping
  // installer, an Info.plist entry via electron-forge completes the
  // system-registered handshake; dev-mode setAsDefaultProtocolClient
  // is enough for the exit test that emits open-url from main.
  app.setAsDefaultProtocolClient(IDENTITY.scheme);
  app.on("open-url", (event, url) => {
    event.preventDefault();
    forwardDeepLink(url);
  });
  // Single-instance lock so a second `open substrate://...` focuses
  // the existing window and hands off its argv-carried URL rather
  // than launching a second app.
  singleInstanceLock = app.requestSingleInstanceLock();
  if (!singleInstanceLock) {
    app.quit();
  } else {
    app.on("second-instance", (_e, argv) => {
      const win = currentWindow();
      if (win) {
        if (win.isMinimized()) win.restore();
        if (!GATE_ISOLATED) win.focus();
      }
      for (const arg of argv) {
        if (typeof arg === "string" && arg.toLowerCase().startsWith(IDENTITY.scheme + "://")) forwardDeepLink(arg);
      }
    });
  }
  void app.whenReady().then(async () => {
    // Sprint 094: a second instance (lock not acquired) has already called
    // app.quit(); it must not set up logging or spawn a backend on its way
    // out. Electron's requestSingleInstanceLock example registers its
    // whenReady work only in the lock-acquired branch; this guard is that.
    if (!singleInstanceLock) return;
    const logPath = setupLogFile();
    appLogPath = logPath;
    openTrace();
    await restoreShellPath();
    // Sprint 678: the service host is forked after the login shell's PATH is restored, so it inherits the PATH the
    // daemon's child gets (the CLIs and ptys it will hold later need it), and before the daemon and the first window.
    forkServiceHost(ServiceHostStartedReason.BOOT);
    spawnServer();
    try {
      const port = await waitForPortReadback(Date.now() + READBACK_TIMEOUT_MS);
      log("server bound port=" + port);
      await pollHealth(port, Date.now() + HEALTH_TIMEOUT_MS);
      log("server up on http://127.0.0.1:" + port);
      serverUp = true;
    } catch (err) {
      log("startup failed: " + (err as Error).message);
      // F7. On a packaged Finder-launched app, a silent quit leaves the
      // user with nothing. Show a dialog naming the failure + the log
      // path. Source-mode / terminal launches also get the dialog but
      // still see the traceback in the terminal.
      // Name the log only when one was opened (packaged mode). Source mode logs to the terminal;
      // naming ~/Library/Logs/... there pointed at a file that was never written (UI sprint 097).
      const logHint = logPath ? "\n\nLog: " + logPath : "\n\nSee the terminal output for the server's error.";
      dialog.showErrorBox(
        "Substrate could not start",
        "The backend server did not come up.\n\n" + (err as Error).message + logHint,
      );
      killServerGroup();
      pendingQuitCause = AppQuitRequestedCause.STARTUP_FAILED;
      app.quit();
      return;
    }
    createWindow(WindowOpenedCause.BOOT);
    // The menu reports each command it sends to a window (MENU_COMMAND_SENT).
    installMenu(currentWindow, () => createWindow(WindowOpenedCause.MENU), (command: string, win: BrowserWindow) => traceEmit(Signal.MENU_COMMAND_SENT, { command }, win.id));
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(WindowOpenedCause.ACTIVATE);
    });
  });
  // F6. macOS lifecycle: closing every window does NOT quit the app;
  // clicking the Dock icon fires `activate` and reopens a window. The
  // window's server MUST outlive the window — otherwise `activate`
  // recreates the window pointing at a dead port. Kill the server only
  // on real quit (Cmd-Q → `before-quit`) or on non-macOS platforms.
  // Review 2026-09-28 § F6.
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") { pendingQuitCause = AppQuitRequestedCause.LAST_WINDOW; app.quit(); }
  });
  app.on("before-quit", (event) => {
    noteQuit(pendingQuitCause);
    if (!serverProc || serverExited) { holdQuitForHosts(event); return; }
    event.preventDefault();
    if (quitAfterServer) return;
    quitAfterServer = true;
    log("quit requested; waiting for server shutdown");
    serverProc.once("exit", () => app.quit());
    killServerGroup();
  });
  // The launch's closing record: the server's exit and the trace's write and loss counts (S2: the
  // last line of main.jsonl). will-quit runs after before-quit has waited for the server.
  app.on("will-quit", closeTrace);
  // Sprint 085 followup — renderer asks main to close its window
  // when Cmd-W closes the last remaining pane.
  ipcMain.on("native:close-window", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.close();
  });

  // F362: File ▸ Open Record… (⌘O) when the window has no pane picker showing. The same dialog the
  // menu opened itself until then; the window attaches the picked record.
  ipcMain.handle("native:open-record", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const r = await dialog.showOpenDialog(win as BrowserWindow, {
      title: "Open Record",
      properties: ["openDirectory"],
      buttonLabel: "Open",
    });
    const picked = !r.canceled && r.filePaths.length > 0;
    traceEmit(Signal.NATIVE_DIALOG_CLOSED, { dialog: NativeDialogClosedDialog.OPEN_RECORD, outcome: picked ? NativeDialogClosedOutcome.PICKED : NativeDialogClosedOutcome.CANCELLED }, win ? win.id : null);
    return picked ? r.filePaths[0] : null;
  });

  // Sprint 086 — Records surface "Add workspace" folder picker.
  // Returns the chosen path or null on cancel. Same shape as
  // menu:open-record's dialog, but the picked path is a workspace not
  // a record.
  ipcMain.handle("native:pick-folder", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const r = await dialog.showOpenDialog(win as BrowserWindow, {
      title: "Add workspace",
      properties: ["openDirectory"],
      buttonLabel: "Add",
    });
    const picked = !r.canceled && r.filePaths.length > 0;
    traceEmit(Signal.NATIVE_DIALOG_CLOSED, { dialog: NativeDialogClosedDialog.PICK_FOLDER, outcome: picked ? NativeDialogClosedOutcome.PICKED : NativeDialogClosedOutcome.CANCELLED }, win ? win.id : null);
    return picked ? r.filePaths[0] : null;
  });
}
