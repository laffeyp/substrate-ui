// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The bar line's settings tail (UI sprint 172; design sheet 22b, D76, D79): each setting named,
// and each language shift since the last setting change written right after the setting its
// measure answers to, as its short name and ↑/↓ in that group's colour. More than two in one group
// collapse to a count. `/language clear` hides the shifts so far; `/language off` hides them all.

import { LANGUAGE_MEASURES, LanguageGroup } from "../vocabulary/language_measures.gen";
import type { LanguageView } from "../controller/projections/projection_types";
import { GROUP_COLOR, LanguageStreamId, shiftNote } from "../views/language_series";

export interface TailSeg {
  text: string;
  color: string;
  title: string;
  shift: boolean;
}

const NAME = "#62676f";
const VALUE = "#9aa0a8";
const MAX_LISTED = 2;
const HANDOFF_NOTE =
  "how readily the model hands work to delegate, review or build instead of doing it itself; /handoff rare|normal|eager";
const THINK_NOTE =
  "whether the model's thinking output is asked for: on, off, or auto (the per-model probe decides); /think on|off|auto";

/** The text between two settings; sprint 461: the bar line may wrap at it, and nowhere else in the
 * tail. */
export const TAIL_SEPARATOR = " · ";

export function settingsTail(opts: {
  guidance: string;
  length: string;
  tone: string;
  handoff: string;
  /** Sprint 553 — the model's thinking switch: on, off, or auto (the per-model probe decides). */
  think: string;
  language: LanguageView | null;
  off: boolean;
  clearedSeq: number;
}): TailSeg[] {
  const settings: [string, string][] = [
    [LanguageGroup.GUIDANCE, opts.guidance],
    [LanguageGroup.LENGTH, opts.length],
    [LanguageGroup.TONE, opts.tone],
  ];
  const view = opts.language;
  const since = Math.max(opts.clearedSeq, ...(view?.changes || []).map((c) => c.seq));
  const shifts =
    opts.off || !view
      ? []
      : view.shifts.filter((sh) => sh.stream === LanguageStreamId.Model && sh.seq > since);
  const segs: TailSeg[] = [];
  for (const [group, value] of settings) {
    segs.push({ text: TAIL_SEPARATOR, color: NAME, title: "", shift: false });
    segs.push({ text: `${group} `, color: NAME, title: "", shift: false });
    segs.push({ text: value, color: VALUE, title: "", shift: false });
    const mine = shifts.filter((sh) => LANGUAGE_MEASURES[sh.measure]?.group === group);
    const color = GROUP_COLOR[group];
    const position = group === LanguageGroup.GUIDANCE ? null : value;
    if (mine.length > MAX_LISTED) {
      const title = mine
        .map((sh) => shiftNote(sh.measure, sh.direction, sh.turn, position))
        .join(" ");
      segs.push({ text: " ", color: NAME, title: "", shift: false });
      segs.push({ text: `${mine.length} shifts`, color, title, shift: true });
      continue;
    }
    for (const sh of mine) {
      segs.push({ text: " ", color: NAME, title: "", shift: false });
      segs.push({
        text: `${LANGUAGE_MEASURES[sh.measure].short} ${sh.direction === "up" ? "↑" : "↓"}`,
        color,
        title: shiftNote(sh.measure, sh.direction, sh.turn, position),
        shift: true,
      });
    }
  }
  // UI sprint 184 (kernel K334): handoff has no language measure, so it carries no shifts.
  segs.push({ text: TAIL_SEPARATOR, color: NAME, title: "", shift: false });
  segs.push({ text: "handoff ", color: NAME, title: HANDOFF_NOTE, shift: false });
  segs.push({ text: opts.handoff, color: VALUE, title: HANDOFF_NOTE, shift: false });
  // Sprint 553 — the model's thinking switch, after handoff; it carries no language measure either.
  segs.push({ text: TAIL_SEPARATOR, color: NAME, title: "", shift: false });
  segs.push({ text: "think ", color: NAME, title: THINK_NOTE, shift: false });
  segs.push({ text: opts.think, color: VALUE, title: THINK_NOTE, shift: false });
  return segs;
}
