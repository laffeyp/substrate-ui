// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// src/renderer/views/event_time.ts — when each event happened, from the record's own clock.
//
// Every envelope carries `t`, the Unix time its write was committed, to the microsecond. Before
// 2026-10-10 the graph's time column read a table copied from the design prototype's sample
// record (seqs 214–244) and a fallback keyed on seq ranges, so a real session's events all read
// "t+0.0s" or "t+2s", and the selected event always said "into turn 9".
//
// The column is the time since the session's first event, so it only increases and the gap
// between turns shows. The selected event's line adds its time into its turn, measured from the
// turn's UserMessage.

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";

export interface TimedEvent {
  seq: number;
  kind: string;
  t?: number | null;
  payload?: Record<string, unknown>;
}

export interface EventTime {
  sinceStart: number;
  intoTurn: number | null;
  turn: number | null;
}

export class TimeFold {
  readonly times = new Map<number, EventTime>();
  private start: number | null = null;
  private turnStart: number | null = null;
  private turn: number | null = null;

  add(e: TimedEvent): void {
    if (typeof e.t !== "number") return;
    if (this.start === null) this.start = e.t;
    if (e.kind === EnvelopeKind.UserMessage) {
      this.turnStart = e.t;
      const idx = e.payload?.turn_index;
      this.turn = typeof idx === "number" ? idx : this.turn === null ? 0 : this.turn + 1;
    }
    this.times.set(e.seq, {
      sinceStart: Math.max(0, e.t - this.start),
      intoTurn: this.turnStart === null ? null : Math.max(0, e.t - this.turnStart),
      turn: this.turn,
    });
  }

  reset(): void {
    this.times.clear();
    this.start = null;
    this.turnStart = null;
    this.turn = null;
  }
}

export function eventTimes(events: readonly TimedEvent[]): Map<number, EventTime> {
  const fold = new TimeFold();
  for (const e of events) fold.add(e);
  return fold.times;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;

function coarse(seconds: number): string {
  const s = Math.floor(seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (s < HOUR) return `${Math.floor(s / MINUTE)}m${pad(s % MINUTE)}s`;
  if (s < DAY) return `${Math.floor(s / HOUR)}h${pad(Math.floor((s % HOUR) / MINUTE))}m`;
  if (s < MONTH) return `${Math.floor(s / DAY)}d${pad(Math.floor((s % DAY) / HOUR))}h`;
  return `${Math.floor(s / MONTH)}mo${pad(Math.floor((s % MONTH) / DAY))}d`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 1) return `${Math.round(seconds * 1000)}ms`;
  if (seconds < 10) return `${seconds.toFixed(2)}s`;
  if (seconds < MINUTE) return `${seconds.toFixed(1)}s`;
  return coarse(seconds);
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return s < MINUTE ? `${s}s` : coarse(s);
}

export function formatElapsed(seconds: number): string {
  return `t+${formatDuration(seconds)}`;
}

export function describeEventTime(time: EventTime | undefined): string {
  if (!time) return "";
  const at = formatElapsed(time.sinceStart);
  if (time.turn === null || time.intoTurn === null) return `${at} · session open`;
  return `${at} · ${formatDuration(time.intoTurn)} into turn ${time.turn}`;
}
