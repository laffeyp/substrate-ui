// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app } from "electron";
import * as path from "node:path";
import { buildCommits } from "../build_commits";
import {
  createChecker,
  type Broken,
  type CheckedRecord,
  type Checker,
} from "../invariants/checker";
import { pairedWithServer } from "../invariants/server_pairing";
import {
  AppBootedHomeKind,
  Signal,
  TraceLostProcess,
  TraceOpenedProcess,
  VOCAB_VERSION,
  type SignalPayloads,
} from "../../signals.gen";
import { unfinishedPreviousBoot } from "./previous_boot";
import { readServerRecords } from "./server_record_follower";
import {
  append,
  capWindowFiles,
  closeFiles,
  noteLost,
  openFolder,
  seal,
  takeUnreported,
  totals,
  traceFolder,
} from "./trace_files";

export { traceFolder };

// Each launch writes <logs>/traces/<boot_id>/: main.jsonl (main's records), window-<id>.jsonl (each
// window's records, received over native:signal) and server.jsonl (written by server.py, which gets
// the folder and the boot id in its environment). One JSON object per line. Every line carries the
// record context: boot_id, process, proc_seq (the order key), wall (recorded, never used to order),
// window_id. Every write failure is seen: it is counted, and the next line that can be written is a
// TRACE_LOST with the count. The server reports its own losses on stdout and main records them
// (TRACE_LOST, process server). No file has a size cap and no launch folder is removed;
// SUBSTRATE_TRACE_CAP caps the window files and SUBSTRATE_SERVER_TRACE_CAP the server's, for the
// loss gate only.
// SUBSTRATE_TRACE_CAP (bytes) is a test seam: harness/shakeout/trace_files.ts sets it low to force
// losses.

/** A record main held before its trace opened: written after APP_BOOTED and TRACE_OPENED. */
type HeldRecord = {
  tag: Signal;
  payload: SignalPayloads[Signal];
  windowId: number | null;
  wall: string;
};

let boot = "";
let checker: Checker;
let opened = false;
let closed = false;
let held: HeldRecord[] = [];
let mainSeq = 0;
const windowSeq = new Map<string, number>();
let windowsOpened = 0;
let serverLost = 0;
let serverExitCode: number | null = null;
let inMainRecord = false;

export const bootId = (): string => boot;

export function noteWindowOpened(): void {
  windowsOpened += 1;
}

// A new server process counts its trace losses from zero.
export function noteServerSpawned(): void {
  serverLost = 0;
}

// The server's trace losses (daemon/trace.py _Trace): each report is its running total; main writes
// the difference to main.jsonl as TRACE_LOST (process server) and counts it on APP_QUIT_COMPLETED.
export function noteServerLoss(total: number): void {
  if (total <= serverLost) return;
  const count = total - serverLost;
  serverLost = total;
  noteLost(count);
  traceEmit(Signal.TRACE_LOST, { process: TraceLostProcess.SERVER, count });
}

export function noteServerExit(code: number | null): void {
  serverExitCode = code;
}

// The runtime checker (electron/main/invariants): every record main writes, its own and each
// window's, goes past the vocabulary's rules in the order it is written, whether or not the write
// succeeded; a record that breaks one is followed in main.jsonl by an INVARIANT_BROKEN.
// The timing rules are also checked on a timer, so a wait that no record ends still breaks when its
// window passes; the timer does not hold the app open.
function writeBroken(found: Broken[]): void {
  for (const broken of found) {
    mainRecord(
      Signal.INVARIANT_BROKEN,
      { rule: broken.rule, context: broken.context },
      broken.window_id,
    );
  }
}

// The server's records are read on the timer, at the close, and before a record a rule counts
// against
// them. A main thread that was held past the timer reads them before the next record, so a wait the
// server has already answered is not judged late.
const SERVER_READ_MS = 250;
let serverReadAt = 0;

function readServer(): void {
  const folder = traceFolder();
  if (!folder) return;
  serverReadAt = performance.now();
  readServerRecords(folder, (record) => writeBroken(checker.see(record as CheckedRecord)));
}

function checkRecord(record: CheckedRecord): void {
  if (pairedWithServer(record) || performance.now() - serverReadAt > SERVER_READ_MS) readServer();
  writeBroken(checker.see(record));
}

export function startTrace(): void {
  const cap = Number(process.env.SUBSTRATE_TRACE_CAP);
  capWindowFiles(cap > 0 ? cap : Infinity);
  const stamp = new Date().toISOString().replace(/[-:.]/g, "").replace("T", "-").slice(0, 15);
  boot = stamp + "-" + Math.random().toString(16).slice(2, 8);
  checker = createChecker();
  setInterval(() => {
    if (opened && !closed) {
      readServer();
      writeBroken(checker.tick());
    }
  }, SERVER_READ_MS).unref();
}

// Main's records, typed by tag from the vocabulary (signals.gen.ts). windowId: the window a
// record is about (WINDOW_*, NATIVE_DIALOG_CLOSED, MENU_COMMAND_SENT, ...), in the record context's
// window_id; null for the app as a whole.
export function mainRecord<K extends Signal>(
  tag: K,
  payload: SignalPayloads[K],
  windowId: number | null = null,
): boolean {
  // After the closing record nothing can report a loss in the trace; say it on stderr
  // (substrate.log).
  if (closed) {
    process.stderr.write("[electron] trace closed; " + tag + " not written\n");
    return false;
  }
  // Before the trace opens (an open-url on a cold launch comes before whenReady), a record
  // is held, and openTrace writes it after APP_BOOTED and TRACE_OPENED, so APP_BOOTED stays first
  // (S1).
  if (!opened) {
    held.push({ tag, payload, windowId, wall: new Date().toISOString() });
    return true;
  }
  return writeMainRecord(tag, payload, windowId, new Date().toISOString());
}

function writeMainRecord(
  tag: Signal,
  payload: SignalPayloads[Signal],
  windowId: number | null,
  wall: string,
): boolean {
  const record = {
    boot_id: boot,
    process: "main",
    proc_seq: mainSeq++,
    wall,
    window_id: windowId,
    name: tag,
    payload,
  };
  const wrote = append("main.jsonl", record);
  // The checker emits an INVARIANT_BROKEN through mainRecord when a record breaks a rule; that note
  // must be written but NOT itself checked, or it recurses — checkRecord → writeBroken →
  // mainRecord → writeMainRecord → checkRecord — and the nested contexts grow until
  // JSON.stringify overflows and main crashes (RangeError: Invalid string length). inMainRecord
  // breaks the cycle: only the top-level record is checked; notes written during that check are
  // not re-checked.
  if (!inMainRecord) {
    inMainRecord = true;
    try {
      checkRecord(record);
    } finally {
      inMainRecord = false;
    }
  }
  return wrote;
}

function reportLoss(name: string, processName: TraceLostProcess, wrote: boolean): void {
  const count = takeUnreported(name, wrote);
  if (count > 0) mainRecord(Signal.TRACE_LOST, { process: processName, count });
}

// main's own records; a loss on main.jsonl is reported by the next main record that is written.
export function traceEmit<K extends Signal>(
  tag: K,
  payload: SignalPayloads[K],
  windowId: number | null = null,
): void {
  const wrote = mainRecord(tag, payload, windowId);
  if (!inMainRecord) {
    inMainRecord = true;
    reportLoss("main.jsonl", TraceLostProcess.MAIN, wrote);
    inMainRecord = false;
  }
}

export function openTrace(gateIsolated: boolean): void {
  // The commits first: buildCommits runs git, and nothing may be written between the folder and
  // APP_BOOTED.
  const commits = buildCommits(app.isPackaged);
  opened = true;
  let folder: string;
  try {
    folder = openFolder(path.join(app.getPath("logs"), "traces"), boot);
  } catch (failure) {
    noteLost(held.length);
    process.stderr.write(
      "[electron] trace folder not created: " +
        (failure as Error).message +
        "; " +
        held.length +
        " held record(s) not written\n",
    );
    held = [];
    return;
  }
  traceEmit(Signal.APP_BOOTED, {
    app_version: app.getVersion(),
    app_commit: commits.app_commit,
    kernel_commit: commits.kernel_commit,
    vocab_version: VOCAB_VERSION,
    packaged: app.isPackaged,
    home_kind: process.env.SUBSTRATE_HOME ? AppBootedHomeKind.ENV : AppBootedHomeKind.DEFAULT,
    gate_isolated: gateIsolated,
    // which install wrote this trace (its identity record's name, or "Substrate Dev").
    app_name: app.getName(),
  });
  traceEmit(Signal.TRACE_OPENED, { process: TraceOpenedProcess.MAIN });
  const pending = held;
  held = [];
  for (const entry of pending) {
    writeMainRecord(entry.tag, entry.payload, entry.windowId, entry.wall);
  }
  const unfinished = unfinishedPreviousBoot(path.dirname(folder), boot);
  if (unfinished) {
    mainRecord(Signal.INVARIANT_BROKEN, {
      rule: "S2",
      context: { state: unfinished, recent: [] },
    });
  }
  process.stderr.write("[electron] trace: " + folder + "\n");
}

// A window's records. The window stamps proc_seq and pane_id; main adds the launch and
// window. Until a window stamps its own proc_seq, main numbers what it receives from that window.
export function writeWindowRecord(windowId: number | null, record: unknown): void {
  const key = "window-" + windowId + ".jsonl";
  const seq = windowSeq.get(key) ?? 0;
  windowSeq.set(key, seq + 1);
  const fields: Partial<CheckedRecord> & { proc_seq?: unknown } =
    record && typeof record === "object" ? record : {};
  const stamped = {
    boot_id: boot,
    process: "window",
    proc_seq: typeof fields.proc_seq === "number" ? fields.proc_seq : seq,
    wall: new Date().toISOString(),
    window_id: windowId,
    ...fields,
  };
  const wrote = append(key, stamped);
  reportLoss(key, TraceLostProcess.WINDOW, wrote);
  checkRecord(stamped as CheckedRecord);
}

// The launch's closing record (S2) and the trace files' close. will-quit runs it; so does
// onBackendDied, whose app.exit skips will-quit.
export function closeTrace(): void {
  if (!traceFolder() || closed) return;
  // A timing rule whose window passed before the close is written before the closing record (S2).
  readServer();
  writeBroken(checker.tick());
  // Drain the async write queues synchronously so written/lost are final before the closing record,
  // and seal them so no later async drain races the quit-time writes.
  seal();
  const { written, lost } = totals();
  traceEmit(Signal.APP_QUIT_COMPLETED, {
    server_exit_code: serverExitCode,
    windows_opened: windowsOpened,
    signals_written: written,
    signals_lost: lost,
  });
  // The closing record was enqueued under the seal; write it (and any INVARIANT_BROKEN the checker
  // emitted while checking it) before the fds close.
  seal();
  closed = true;
  closeFiles();
}
