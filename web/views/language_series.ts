// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import {
  LANGUAGE_INTENTS,
  LANGUAGE_MEASURES,
  LanguageGroup,
} from "../vocabulary/language_measures.gen";
import type { LanguageLane, LanguageLine, LanguageView } from "../controller";

export const LanguageStreamId = {
  Model: "model",
  User: "user",
  Relation: "relation",
} as const;
export type LanguageStreamIdValue = (typeof LanguageStreamId)[keyof typeof LanguageStreamId];

export const LANGUAGE_STREAM_TABS: { id: LanguageStreamIdValue; label: string }[] = [
  { id: LanguageStreamId.Model, label: "replies" },
  { id: LanguageStreamId.User, label: "messages" },
  { id: LanguageStreamId.Relation, label: "turns" },
];

export const LanguageViewMode = {
  Bars: "bars",
  Deviation: "deviation",
  Ribbons: "ribbons",
  // UI sprint 174: the turns stream's views.
  Sides: "side by side",
  Measures: "measures",
} as const;
export type LanguageViewModeValue = (typeof LanguageViewMode)[keyof typeof LanguageViewMode];

/** The views a stream offers: replies and messages are one text per row; turns pair a message with
 *  its reply, so they show both sides, or the measures that compare them. */
export function languageViewTabs(stream: LanguageStreamIdValue): LanguageViewModeValue[] {
  return stream === LanguageStreamId.Relation
    ? [LanguageViewMode.Sides, LanguageViewMode.Measures]
    : [LanguageViewMode.Bars, LanguageViewMode.Deviation, LanguageViewMode.Ribbons];
}

/** The view drawn: the one asked for when the stream offers it, else the stream's first. */
export function languageView(
  stream: LanguageStreamIdValue,
  view: LanguageViewModeValue | undefined,
): LanguageViewModeValue {
  const tabs = languageViewTabs(stream);
  return view && tabs.includes(view) ? view : tabs[0];
}

export const GROUP_COLOR: Record<string, string> = {
  [LanguageGroup.LENGTH]: "#82a5c8",
  [LanguageGroup.TONE]: "#7fb3b8",
  [LanguageGroup.GUIDANCE]: "#c9a0b8",
  [LanguageGroup.OTHER]: "#9aa0a8",
};
// The turns stream's pair measures answer to no setting but length ratio; they take the palette's
// colours by what they compare.
const RELATION_GROUPS: Record<string, { label: string; color: string }> = {
  length_ratio: { label: "LENGTH", color: GROUP_COLOR[LanguageGroup.LENGTH] },
  lexical_echo: { label: "ECHO", color: GROUP_COLOR[LanguageGroup.GUIDANCE] },
  phrase_copy_share: { label: "ECHO", color: GROUP_COLOR[LanguageGroup.GUIDANCE] },
  phrase_copy_longest_run: { label: "ECHO", color: GROUP_COLOR[LanguageGroup.GUIDANCE] },
  ncd: { label: "ECHO", color: GROUP_COLOR[LanguageGroup.GUIDANCE] },
  window_lsm: { label: "STYLE", color: GROUP_COLOR[LanguageGroup.TONE] },
};
export function relationGroup(key: string): { label: string; color: string } {
  return RELATION_GROUPS[key] || { label: "", color: GROUP_COLOR[LanguageGroup.OTHER] };
}
// The settings a group answers to, as the session's controls name them.
export const GROUP_CONTROL: Record<string, string> = {
  [LanguageGroup.LENGTH]: "length",
  [LanguageGroup.TONE]: "tone",
};

const RELATION_PAIRING_FINAL = "final";

export function fmt(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 100) return String(Math.round(v));
  if (a >= 10) return v.toFixed(1).replace(/\.0$/, "");
  return v.toFixed(a >= 1 ? 1 : 2).replace(/\.?0+$/, "") || "0";
}

/** The hover text of one shift, in the lens and on the bar line: what moved, where it was flagged,
 *  and, where the setting's text states one, the direction that text asks for. */
export function shiftNote(
  measure: string,
  direction: string,
  turn: number,
  position: string | null,
): string {
  const m = LANGUAGE_MEASURES[measure];
  let note = `${m.short} ${direction}, flagged at turn ${turn}.`;
  const control = GROUP_CONTROL[m.group];
  if (!control || !position) return note;
  const intent = (LANGUAGE_INTENTS[control]?.[position] || []).find(([k]) => k === measure);
  note += ` ${control[0].toUpperCase()}${control.slice(1)} is ${position}`;
  note += intent ? `; its text asks for ${intent[1] === "down" ? "less" : "more"} of this.` : ".";
  return note;
}

export function fmtSigned(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`;
}

/** The smallest of 1, 2, 2.5 and 5 times a power of ten at or above `x`; 0 for 0. */
export function niceCeil(x: number): number {
  if (!(x > 0)) return 0;
  const p = 10 ** Math.floor(Math.log10(x));
  for (const f of [1, 2, 2.5, 5, 10]) if (f * p >= x * (1 - 1e-12)) return f * p;
  return 10 * p;
}

export interface Series {
  turns: { turn: number; seq: number }[];
  value: (key: string, turn: number) => number | null;
  window: (key: string, turn: number) => number | null;
  deviation: (key: string, turn: number) => number | null;
  seqOf: (key: string, turn: number) => number | null;
  lane: (key: string) => LanguageLane | null;
}

export function laneSeries(view: LanguageView, stream: string, keys: readonly string[]): Series {
  const lanes = view.lanes[stream] || {};
  const at = new Map<
    string,
    Map<number, { seq: number; value: number; window: number | null; deviation: number | null }>
  >();
  const turnSeq = new Map<number, number>();
  for (const key of keys) {
    const m = new Map<
      number,
      { seq: number; value: number; window: number | null; deviation: number | null }
    >();
    for (const p of lanes[key]?.points || []) {
      m.set(p.turn, { seq: p.seq, value: p.value, window: p.window, deviation: p.deviation });
      if (!turnSeq.has(p.turn)) turnSeq.set(p.turn, p.seq);
    }
    at.set(key, m);
  }
  return {
    turns: [...turnSeq.entries()].sort((a, b) => a[0] - b[0]).map(([turn, seq]) => ({ turn, seq })),
    value: (k, t) => at.get(k)?.get(t)?.value ?? null,
    window: (k, t) => at.get(k)?.get(t)?.window ?? null,
    deviation: (k, t) => at.get(k)?.get(t)?.deviation ?? null,
    seqOf: (k, t) => at.get(k)?.get(t)?.seq ?? null,
    lane: (k) => lanes[k] || null,
  };
}

export function relationSeries(view: LanguageView, keys: readonly string[]): Series {
  const finals = view.lines.filter(
    (l) => l.stream === LanguageStreamId.Relation && l.pairing === RELATION_PAIRING_FINAL,
  );
  const byTurn = new Map<number, LanguageLine>();
  for (const l of finals) byTurn.set(Number(l.turn), l);
  const num = (x: unknown): number | null =>
    typeof x === "number" && Number.isFinite(x) ? x : null;
  return {
    turns: [...byTurn.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([turn, l]) => ({ turn, seq: l.seq })),
    value: (k, t) => (keys.includes(k) ? num(byTurn.get(t)?.values[k]) : null),
    window: () => null,
    deviation: () => null,
    seqOf: (_k, t) => byTurn.get(t)?.seq ?? null,
    lane: () => null,
  };
}

export function settingAt(view: LanguageView, seq: number | null, control: string): string | null {
  if (seq === null) return null;
  const line = view.lines.find((l) => l.seq === seq) as
    (LanguageLine & Record<string, unknown>) | undefined;
  const v = line ? line[`setting_${control}`] : null;
  return typeof v === "string" ? v : null;
}

/** Words in a stream's trailing window as of `seq`: the latest line of that stream at or before it.
 */
export function windowWords(view: LanguageView, stream: string, seq: number): number {
  let n = 0;
  for (const l of view.lines) {
    if (l.seq > seq) break;
    if (l.stream !== stream) continue;
    const words = (l.values.window as Record<string, unknown> | undefined)?.words;
    if (typeof words === "number") n = words;
  }
  return n;
}
