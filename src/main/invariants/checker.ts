// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { Signal } from "../../shared/signals.gen";
import { broken, paneOf, tagOf, type Broken, type CheckedRecord } from "./checked_record";
import { createPaneRules } from "./pane_rules";
import { createProgressWatchdog } from "./progress_watchdog";
import { createServerPairing } from "./server_pairing";
import { createTimingRules } from "./timing_rules";

export const RECENT = 20;
export type { Broken, CheckedRecord } from "./checked_record";

export interface Checker {
  see: (record: CheckedRecord) => Broken[];
  tick: () => Broken[];
}

const firstOf = (process: string): Signal => {
  if (process === "main") {
    return Signal.APP_BOOTED;
  }
  return process === "server" ? Signal.SERVER_STARTED : Signal.WINDOW_BOOTED;
};

export function createChecker(now: () => number = () => performance.now()): Checker {
  const recent: CheckedRecord[] = [];
  const started = new Set<string>();
  let quitting = false;
  const isQuitting = (): boolean => quitting;
  const pairing = createServerPairing(recent);
  const timing = createTimingRules({
    now,
    recent,
    quitting: isQuitting,
    serverHasPort: pairing.hasPort,
  });
  const watchdog = createProgressWatchdog({ now, recent, quitting: isQuitting });
  const panes = createPaneRules(recent);

  function checkFirstRecord(record: CheckedRecord, tag: Signal | null, out: Broken[]): void {
    const stream = record.process === "window" ? `window-${record.window_id}` : record.process;
    if (started.has(stream)) {
      return;
    }
    started.add(stream);
    const first = firstOf(record.process);
    const crashed = record.process === "server" && tag === Signal.SERVER_UNCAUGHT;
    if (tag !== first && !crashed) {
      const state = {
        process: record.process,
        window_id: record.window_id,
        first: record.name,
        expected: first,
      };
      out.push(broken("S1", record.window_id, state, recent));
    }
  }

  function endWindowState(record: CheckedRecord, tag: Signal | null): void {
    if (record.process === "window" && tag === Signal.WINDOW_BOOTED) {
      panes.endEditorRuns(record.window_id);
      watchdog.clearWindow(record.window_id);
    }
    if (record.process === "main" && tag === Signal.WINDOW_CLOSED) {
      watchdog.clearWindow(record.window_id);
    }
  }

  function checkPane(record: CheckedRecord, tag: Signal | null, out: Broken[]): void {
    const paneId = paneOf(record);
    if (record.process !== "window" || paneId === null) {
      return;
    }
    const key = `${record.window_id}:${paneId}`;
    if (tag === Signal.PANE_CLOSED) {
      panes.close(record, key, paneId, out);
      watchdog.drop(key);
      return;
    }
    watchdog.note(record, tag, key);
    panes.apply(record, tag, key, paneId, out);
  }

  function see(record: CheckedRecord): Broken[] {
    recent.push(record);
    if (recent.length > RECENT) {
      recent.shift();
    }
    const out: Broken[] = [];
    timing.expire(out);
    watchdog.check(out);
    const tag = tagOf(record);
    timing.observe(record, tag);
    if (record.process === "main" && tag === Signal.APP_QUIT_REQUESTED) {
      quitting = true;
    }
    checkFirstRecord(record, tag, out);
    if (record.process === "server") {
      pairing.countServer(record, tag);
      return out;
    }
    if (record.process === "window") {
      pairing.checkWindow(record, tag, out);
    }
    endWindowState(record, tag);
    checkPane(record, tag, out);
    return out;
  }

  function tick(): Broken[] {
    const out: Broken[] = [];
    timing.expire(out);
    watchdog.check(out);
    return out;
  }

  return { see, tick };
}
