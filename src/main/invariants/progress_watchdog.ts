// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { Signal, TEMPORAL_WITHIN_MS } from "../../shared/signals.gen";
import { broken, paneOf, type Broken, type CheckedRecord } from "./checked_record";

interface Progress {
  maxAppended: number;
  maxAnswered: number;
  lastProgress: number;
  from: CheckedRecord | null;
  broke: boolean;
}

export interface WatchdogContext {
  now: () => number;
  recent: readonly CheckedRecord[];
  quitting: () => boolean;
}

export interface ProgressWatchdog {
  check: (out: Broken[]) => void;
  note: (record: CheckedRecord, tag: Signal | null, key: string) => void;
  drop: (key: string) => void;
  clearWindow: (windowId: number | null) => void;
}

const reset = (progress: Progress): void => {
  progress.maxAppended = -1;
  progress.maxAnswered = -1;
  progress.from = null;
  progress.broke = false;
};

export function createProgressWatchdog(context: WatchdogContext): ProgressWatchdog {
  const { now, recent, quitting } = context;
  const progressByPane = new Map<string, Progress>();

  function progressOf(key: string): Progress {
    let progress = progressByPane.get(key);
    if (!progress) {
      progress = { maxAppended: -1, maxAnswered: -1, lastProgress: 0, from: null, broke: false };
      progressByPane.set(key, progress);
    }
    return progress;
  }

  function stalled(progress: Progress, time: number, within: number): boolean {
    return (
      progress.from !== null &&
      progress.maxAppended > progress.maxAnswered &&
      !progress.broke &&
      time - progress.lastProgress > within
    );
  }

  function check(out: Broken[]): void {
    if (quitting()) {
      return;
    }
    const time = now();
    const within = TEMPORAL_WITHIN_MS.T4;
    for (const progress of progressByPane.values()) {
      if (progress.from === null || !stalled(progress, time, within)) {
        continue;
      }
      const state = {
        from: progress.from,
        pane_id: paneOf(progress.from),
        within_ms: within,
        waited_ms: Math.round(time - progress.lastProgress),
      };
      out.push(broken("T4", progress.from.window_id, state, recent));
      progress.broke = true;
    }
  }

  function appended(record: CheckedRecord, progress: Progress): void {
    const seq = Number(record.payload?.last_seq);
    if (!Number.isFinite(seq)) {
      return;
    }
    const wasBehind = progress.maxAppended > progress.maxAnswered;
    if (seq > progress.maxAppended) {
      progress.maxAppended = seq;
    }
    if (!wasBehind && progress.maxAppended > progress.maxAnswered) {
      progress.from = record;
      progress.lastProgress = now();
      progress.broke = false;
    }
  }

  function answered(seq: number, progress: Progress): void {
    if (Number.isFinite(seq) && seq > progress.maxAnswered) {
      progress.maxAnswered = seq;
    }
    progress.lastProgress = now();
    progress.broke = false;
  }

  function note(record: CheckedRecord, tag: Signal | null, key: string): void {
    const payload = record.payload ?? {};
    if (tag === Signal.STREAM_BATCH_FOLDED) {
      appended(record, progressOf(key));
    } else if (tag === Signal.TRANSCRIPT_ROW_DRAWN) {
      answered(Number(payload.seq), progressOf(key));
    } else if (tag === Signal.TRANSCRIPT_ROWS_SKIPPED) {
      answered(Number(payload.last_seq), progressOf(key));
    }
  }

  function clearWindow(windowId: number | null): void {
    for (const [key, progress] of progressByPane) {
      if (key.startsWith(`${windowId}:`)) {
        reset(progress);
      }
    }
  }

  return { check, note, drop: (key) => progressByPane.delete(key), clearWindow };
}
