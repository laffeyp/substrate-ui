// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { TranscriptRole } from "../../controller";
import * as React from "react";
import {
  settings,
  type RevealPolicy,
  type RevealUnit,
  type SettingsState,
} from "../../surface/viewer_settings";
import type { TranscriptRow } from "../../controller";

export interface RevealStep {
  cursor: number;
  spentMs: number;
}

const NEXT_WORD = /\s*\S+/y;

function charTarget(text: string, held: number, due: number): number {
  const target = Math.min(text.length, held + due);
  if (target < text.length && target > held) {
    const last = text.charCodeAt(target - 1);
    if (last >= 0xd800 && last <= 0xdbff) return target + 1;
  }
  return target;
}

function wordTarget(text: string, held: number, due: number): { cursor: number; steps: number } {
  let cursor = held;
  let steps = 0;
  while (steps < due && cursor < text.length) {
    NEXT_WORD.lastIndex = cursor;
    const match = NEXT_WORD.exec(text);
    if (!match) return { cursor: text.length, steps };
    cursor += match[0].length;
    steps += 1;
  }
  return { cursor, steps };
}

export function advanceReveal(
  text: string,
  cursor: number,
  elapsedMs: number,
  rate: number,
  unit: RevealUnit,
): RevealStep {
  const arrived = text.length;
  const held = Math.min(Math.max(0, Math.floor(cursor)), arrived);
  if (!Number.isFinite(rate) || rate <= 0) return { cursor: arrived, spentMs: 0 };
  const due = Math.floor((Math.max(0, elapsedMs) * rate) / 1000);
  if (due < 1 || held >= arrived) return { cursor: held, spentMs: 0 };
  if (unit === "char") {
    const target = charTarget(text, held, due);
    return { cursor: target, spentMs: (Math.min(due, target - held) * 1000) / rate };
  }
  const next = wordTarget(text, held, due);
  return { cursor: next.cursor, spentMs: (next.steps * 1000) / rate };
}

export interface TailRow {
  text: string;
  rate: number;
}

export interface TailStep {
  cursor: number;
  spentMs: number;
  visible: number[];
}

export interface LiveTail {
  boundary: number;
  rows: TranscriptRow[];
}

function tailLength(rows: readonly TailRow[]): number {
  return rows.reduce((sum, row) => sum + row.text.length, 0);
}

export function tailVisible(rows: readonly TailRow[], cursor: number): number[] {
  let start = 0;
  return rows.map((row) => {
    const shown = Math.min(Math.max(0, cursor - start), row.text.length);
    start += row.text.length;
    return shown;
  });
}

export function advanceTail(
  rows: readonly TailRow[],
  cursor: number,
  elapsedMs: number,
  unit: RevealUnit,
): TailStep {
  let held = Math.min(Math.max(0, Math.floor(cursor)), tailLength(rows));
  let remaining = Math.max(0, elapsedMs);
  let spent = 0;
  let start = 0;
  for (const row of rows) {
    const end = start + row.text.length;
    if (held < end) {
      const step = advanceReveal(row.text, held - start, remaining, row.rate, unit);
      held = start + step.cursor;
      spent += step.spentMs;
      remaining -= step.spentMs;
      if (held < end) break;
    }
    start = end;
  }
  return { cursor: held, spentMs: spent, visible: tailVisible(rows, held) };
}

export function policyCursor(
  metered: number,
  total: number,
  policy: RevealPolicy,
  cap: number,
): number {
  switch (policy) {
    case "realtime":
      return total;
    case "offset":
      return Math.min(total, Math.max(metered, total - cap));
    case "strict":
      return metered;
  }
}

export function displayedCursor(
  held: number,
  total: number,
  paused: boolean,
  policy: RevealPolicy,
  cap: number,
): number {
  const clamped = Math.min(Math.max(0, held), total);
  return paused ? clamped : policyCursor(clamped, total, policy, cap);
}

const HARD_BOUNDARY_ROLES = new Set<string>([TranscriptRole.User, TranscriptRole.Ended]);

export function liveTailOf(rows: readonly TranscriptRow[]): LiveTail {
  const found: TranscriptRow[] = [];
  let boundary = Number.NEGATIVE_INFINITY;
  for (let at = rows.length - 1; at >= 0; at -= 1) {
    const row = rows[at];
    if (row.role === TranscriptRole.Thinking || row.role === TranscriptRole.Model) {
      found.push(row);
    } else if (
      HARD_BOUNDARY_ROLES.has(row.role) ||
      (row.role === TranscriptRole.Park && found.length > 0)
    ) {
      boundary = row.seq;
      break;
    }
  }
  return { boundary, rows: found.reverse() };
}

export function meteredRows(tail: LiveTail): TranscriptRow[] {
  return Number.isFinite(tail.boundary) ? tail.rows : [];
}

interface TailCursor {
  turn: string;
  cursor: number;
  jumps: number;
}

export interface PaneFlow {
  paused: boolean;
  jumps: number;
}

const IDLE_FLOW: PaneFlow = { paused: false, jumps: 0 };

export interface LiveRow {
  text: string;
  key: string;
}

const cursorByPane = new Map<string, Pick<TailCursor, "turn" | "cursor">>();
const flowByPane = new Map<string, PaneFlow>();
const flowListeners = new Set<() => void>();

export function paneFlow(paneKey: string): PaneFlow {
  return flowByPane.get(paneKey) ?? IDLE_FLOW;
}

function setFlow(paneKey: string, next: PaneFlow): void {
  flowByPane.set(paneKey, next);
  flowListeners.forEach((listener) => listener());
}

function subscribeFlow(listener: () => void): () => void {
  flowListeners.add(listener);
  return () => {
    flowListeners.delete(listener);
  };
}

export function pauseReveal(paneKey: string): void {
  const flow = paneFlow(paneKey);
  setFlow(paneKey, { paused: !flow.paused, jumps: flow.jumps });
}

export function jumpToLive(paneKey: string): void {
  setFlow(paneKey, { paused: false, jumps: paneFlow(paneKey).jumps + 1 });
}

function subscribeSettings(listener: () => void): () => void {
  return settings.subscribe(listener);
}

export function revealRateFor(
  revealKey: string,
  state: Pick<SettingsState, "revealRate" | "revealRateThinking">,
): number {
  return revealKey.split(":", 1)[0] === "thinking" ? state.revealRateThinking : state.revealRate;
}

function resumeCursor(paneKey: string, turn: string, total: number, jumps: number): TailCursor {
  const saved = cursorByPane.get(paneKey);
  return {
    turn,
    jumps,
    cursor: saved && saved.turn === turn ? Math.min(saved.cursor, total) : total,
  };
}

export function useTailReveal(paneKey: string, turn: string, live: readonly LiveRow[]): number[] {
  const state = React.useSyncExternalStore(subscribeSettings, () => settings.getSnapshot());
  const rows = live.map((row) => ({ text: row.text, rate: revealRateFor(row.key, state) }));
  const total = tailLength(rows);
  const flow = React.useSyncExternalStore(subscribeFlow, () => paneFlow(paneKey));
  const [held, setHeld] = React.useState<TailCursor>(() =>
    resumeCursor(paneKey, turn, total, flow.jumps),
  );
  let current = held;
  if (held.turn !== turn || held.jumps !== flow.jumps) {
    current = { turn, jumps: flow.jumps, cursor: total };
    setHeld(current);
  }
  const policy = state.revealPolicy;
  const cap = state.revealOffsetCap;
  const cursor = displayedCursor(current.cursor, total, flow.paused, policy, cap);
  const latest = React.useRef({
    rows,
    unit: state.revealUnit,
    policy,
    cap,
    turn: current.turn,
    jumps: current.jumps,
    cursor,
  });
  React.useEffect(() => {
    latest.current.rows = rows;
    latest.current.unit = state.revealUnit;
    latest.current.policy = policy;
    latest.current.cap = cap;
    if (latest.current.turn !== current.turn || latest.current.jumps !== current.jumps) {
      latest.current.turn = current.turn;
      latest.current.jumps = current.jumps;
      latest.current.cursor = cursor;
      cursorByPane.set(paneKey, { turn: current.turn, cursor });
    }
  });
  React.useEffect(() => {
    if (cursor === current.cursor) return;
    latest.current.cursor = cursor;
    cursorByPane.set(paneKey, { turn: current.turn, cursor });
    setHeld({ turn: current.turn, jumps: current.jumps, cursor });
  }, [cursor, current.cursor, current.turn, current.jumps, paneKey]);
  const done = cursor >= total;
  const paused = flow.paused;
  React.useEffect(() => {
    if (done || paused) return;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number): void => {
      const tail = latest.current;
      const arrived = tailLength(tail.rows);
      const step = advanceTail(tail.rows, tail.cursor, now - last, tail.unit);
      const next = policyCursor(step.cursor, arrived, tail.policy, tail.cap);
      last = next >= arrived || next !== step.cursor ? now : last + step.spentMs;
      if (next !== tail.cursor) {
        tail.cursor = next;
        cursorByPane.set(paneKey, { turn: tail.turn, cursor: next });
        setHeld({ turn: tail.turn, jumps: tail.jumps, cursor: next });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [done, paused, paneKey, current.turn]);
  return tailVisible(rows, cursor);
}
