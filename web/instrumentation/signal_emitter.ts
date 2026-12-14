// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Signal emitter for the window. The tag and its payload are typed from the vocabulary
// (web/vocabulary/signals.gen.ts, generated from current.json; sprint 363), so the compiler
// rejects an
// unknown tag, a missing or extra field, or a value outside its enum. Buffer exposed as
// window.__vmSignals for the gates to read.
//
// The classic shell's emitter (window.__signals) is in
// _deprecated/classic-tree/web/instrumentation/; the two share no runtime state (sprint 341, plan
// row F6, F348: this comment named a web/instrumentation/ that no longer exists).

import { VOCABULARY, VOCAB_VERSION } from "./vocabulary_loader";
import { Signal, TraceLostProcess, type SignalPayloads } from "../vocabulary/signals.gen";

export type SignalRecord = {
  ts: number;
  proc_seq: number;
  pane_id: number | null;
  name: string;
  category: string;
  stratum: string;
  payload: Record<string, unknown>;
};

const buffer: SignalRecord[] = [];
export const SIGNAL_CAP = 10_000;
const sessionStart = nowMs();

function nowMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

const SEQ_KEY = "substrate.proc_seq";
function storedSeq(): number {
  try {
    return typeof sessionStorage === "undefined"
      ? 0
      : Number(sessionStorage.getItem(SEQ_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}
function storeSeq(next: number): void {
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(SEQ_KEY, String(next));
  } catch {}
}
let procSeq = storedSeq();
let sendLost = 0;
let reportingLoss = false;

const pendingNative: SignalRecord[] = [];
let nativeFlushScheduled = false;

function scheduleNativeFlush(): void {
  if (typeof queueMicrotask === "function") {
    if (!nativeFlushScheduled) {
      nativeFlushScheduled = true;
      queueMicrotask(() => {
        nativeFlushScheduled = false;
        flushNative();
      });
    }
  } else {
    flushNative();
  }
}

function flushNative(): void {
  if (typeof window === "undefined" || pendingNative.length === 0) {
    pendingNative.length = 0;
    return;
  }
  const native = (
    window as unknown as {
      native?: { signal?: (r: SignalRecord) => void; signalBatch?: (r: SignalRecord[]) => void };
    }
  ).native;
  if (!native?.signal && !native?.signalBatch) {
    pendingNative.length = 0;
    return;
  }
  const batch = pendingNative.splice(0, pendingNative.length);
  let sentAny = false;
  if (native.signalBatch) {
    try {
      native.signalBatch(batch);
      sentAny = batch.length > 0;
    } catch {
      sendLost += batch.length;
    }
  } else {
    for (const r of batch) {
      try {
        native.signal!(r);
        sentAny = true;
      } catch {
        sendLost += 1;
      }
    }
  }
  if (sentAny && sendLost > 0 && !reportingLoss) {
    const count = sendLost;
    sendLost = 0;
    reportingLoss = true;
    try {
      emit(Signal.TRACE_LOST, { process: TraceLostProcess.WINDOW, count });
    } finally {
      reportingLoss = false;
    }
  }
}

export function emit<K extends Signal>(
  name: K,
  payload: SignalPayloads[K],
  context: { pane_id?: number | null } = {},
): SignalRecord {
  const spec = VOCABULARY[name];
  const record: SignalRecord = {
    ts: +(nowMs() - sessionStart).toFixed(4),
    proc_seq: procSeq++,
    pane_id: context.pane_id ?? null,
    name,
    category: spec.category,
    stratum: spec.stratum,
    payload: payload as Record<string, unknown>,
  };
  storeSeq(procSeq);
  buffer.push(record);
  if (buffer.length > SIGNAL_CAP) buffer.splice(0, buffer.length - SIGNAL_CAP);
  if (typeof window !== "undefined") {
    (window as unknown as { __vmSignals: SignalRecord[] }).__vmSignals = buffer;
    const native = (
      window as unknown as {
        native?: { signal?: (r: SignalRecord) => void; signalBatch?: (r: SignalRecord[]) => void };
      }
    ).native;
    if (native?.signal || native?.signalBatch) {
      pendingNative.push(record);
      scheduleNativeFlush();
    }
  }
  return record;
}

export function bufferedSignals(): SignalRecord[] {
  return buffer.slice();
}

export function clearBuffer(): void {
  buffer.length = 0;
}

export { VOCAB_VERSION };
