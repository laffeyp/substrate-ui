// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { Signal, TEMPORAL_WITHIN_MS } from "../../shared/signals.gen";
import { broken, isWindow, paneOf, tagOf, type Broken, type CheckedRecord } from "./checked_record";

type Rule = keyof typeof TEMPORAL_WITHIN_MS;

interface Wait {
  rule: Rule;
  from: CheckedRecord;
  at: number;
  window_id: number | null;
  pane_id: number | null;
  answers: (record: CheckedRecord) => boolean;
}

type Ends = (record: CheckedRecord, waiting: Wait) => boolean;

const paneClosed: Ends = (record, waiting) =>
  isWindow(record, waiting.window_id) &&
  waiting.pane_id !== null &&
  paneOf(record) === waiting.pane_id;

const windowReloaded: Ends = (record, waiting) => isWindow(record, waiting.window_id);

const windowClosed: Ends = (record, waiting) =>
  record.process === "main" && waiting.window_id !== null && record.window_id === waiting.window_id;

const quitRequested: Ends = (record, waiting) => record.process === "main" && waiting.rule !== "T3";

const serverExited: Ends = (record, waiting) =>
  record.process === "main" && (waiting.rule === "T1" || waiting.rule === "T2");

const ENDS: Partial<Record<Signal, Ends>> = {
  [Signal.PANE_CLOSED]: paneClosed,
  [Signal.WINDOW_BOOTED]: windowReloaded,
  [Signal.WINDOW_CLOSED]: windowClosed,
  [Signal.APP_QUIT_REQUESTED]: quitRequested,
  [Signal.SERVER_EXITED]: serverExited,
};

const OPEN_ANSWERS: ReadonlySet<string> = new Set([
  Signal.SESSION_OPEN_ACKED,
  Signal.SESSION_OPEN_REFUSED,
]);

const TURN_ANSWERS: ReadonlySet<string> = new Set([
  Signal.TURN_ACK,
  Signal.TURN_REFUSED,
  Signal.TURN_REFUSED_VIEW_ONLY,
]);

export interface TimingContext {
  now: () => number;
  recent: readonly CheckedRecord[];
  quitting: () => boolean;
  serverHasPort: (port: unknown) => boolean;
}

export interface TimingRules {
  expire: (out: Broken[]) => void;
  observe: (record: CheckedRecord, tag: Signal | null) => void;
}

export function createTimingRules(context: TimingContext): TimingRules {
  const { now, recent, quitting, serverHasPort } = context;
  let waits: Wait[] = [];

  function expire(out: Broken[]): void {
    const time = now();
    const kept: Wait[] = [];
    for (const waiting of waits) {
      const within = TEMPORAL_WITHIN_MS[waiting.rule];
      if (time - waiting.at <= within) {
        kept.push(waiting);
        continue;
      }
      const state = {
        from: waiting.from,
        pane_id: waiting.pane_id,
        within_ms: within,
        waited_ms: Math.round(time - waiting.at),
      };
      out.push(broken(waiting.rule, waiting.window_id, state, recent));
    }
    waits = kept;
  }

  function open(rule: Rule, record: CheckedRecord, answers: Wait["answers"]): void {
    if (quitting() && rule !== "T3") {
      return;
    }
    const windowId = record.process === "window" ? record.window_id : null;
    const paneId = paneOf(record);
    waits.push({ rule, from: record, at: now(), window_id: windowId, pane_id: paneId, answers });
  }

  function openFromMain(record: CheckedRecord, tag: Signal | null): void {
    const payload = record.payload ?? {};
    const mainTag = (other: CheckedRecord, expected: Signal): boolean =>
      other.process === "main" && tagOf(other) === expected;
    switch (tag) {
      case Signal.SERVER_SPAWNED:
        open("T1", record, (other) => mainTag(other, Signal.SERVER_BOUND));
        break;
      case Signal.APP_QUIT_REQUESTED:
        open("T3", record, (other) => mainTag(other, Signal.APP_QUIT_COMPLETED));
        break;
      case Signal.SERVER_BOUND:
        if (!serverHasPort(payload.port)) {
          open(
            "T2",
            record,
            (other) =>
              other.process === "server" &&
              tagOf(other) === Signal.SERVER_STARTED &&
              other.payload?.port === payload.port,
          );
        }
        break;
    }
  }

  function openFromPane(record: CheckedRecord, tag: Signal | null): void {
    const paneId = paneOf(record);
    const answeredBy =
      (answers: ReadonlySet<string>) =>
      (other: CheckedRecord): boolean =>
        other.process === "window" &&
        other.window_id === record.window_id &&
        answers.has(other.name) &&
        paneOf(other) === paneId;
    switch (tag) {
      case Signal.SESSION_OPEN_REQUESTED:
        open("T5", record, answeredBy(OPEN_ANSWERS));
        break;
      case Signal.TURN_SUBMITTED:
        open("T6", record, answeredBy(TURN_ANSWERS));
        break;
    }
  }

  function observe(record: CheckedRecord, tag: Signal | null): void {
    const ends = tag === null ? undefined : ENDS[tag];
    waits = waits.filter(
      (waiting) => !waiting.answers(record) && !(ends !== undefined && ends(record, waiting)),
    );
    if (record.process === "main") {
      openFromMain(record, tag);
    }
    if (record.process === "window" && paneOf(record) !== null) {
      openFromPane(record, tag);
    }
  }

  return { expire, observe };
}
