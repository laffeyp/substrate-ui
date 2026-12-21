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
} from "../../shared/signals.gen";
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

export function noteServerSpawned(): void {
  serverLost = 0;
}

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

function writeBroken(found: Broken[]): void {
  for (const broken of found) {
    mainRecord(
      Signal.INVARIANT_BROKEN,
      { rule: broken.rule, context: broken.context },
      broken.window_id,
    );
  }
}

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

export function mainRecord<K extends Signal>(
  tag: K,
  payload: SignalPayloads[K],
  windowId: number | null = null,
): boolean {
  if (closed) {
    process.stderr.write("[electron] trace closed; " + tag + " not written\n");
    return false;
  }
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

export function closeTrace(): void {
  if (!traceFolder() || closed) return;
  readServer();
  writeBroken(checker.tick());
  seal();
  const { written, lost } = totals();
  traceEmit(Signal.APP_QUIT_COMPLETED, {
    server_exit_code: serverExitCode,
    windows_opened: windowsOpened,
    signals_written: written,
    signals_lost: lost,
  });
  seal();
  closed = true;
  closeFiles();
}
