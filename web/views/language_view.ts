// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The language lens (UI sprints 169-171): the kernel's language view of a session record, laid out
// as lanes. Rows are turns, time runs down; each watched measure is a lane; a setting change is a
// full-width rule; a shift is a mark at the reply that raised it; the selected turn's numbers sit
// in one readout row. Pure: the component adds the click handlers. Roadmap
// process/planning/ROADMAP-2026-10-13-language-in-the-app.md; design sheet
// process/planning/design-sheets/2026-10-13-language/.

import {
  LANGUAGE_LSM_MIN_WORDS,
  LANGUAGE_MEASURES,
  LANGUAGE_RELATION_LANES,
  LANGUAGE_WARMUP,
  LANGUAGE_WATCHED,
  LanguageGroup,
} from "../vocabulary/language_measures.gen";
import type { LanguageView } from "../controller";
import {
  fmt,
  fmtSigned,
  GROUP_COLOR,
  GROUP_CONTROL,
  laneSeries,
  LanguageStreamId,
  LanguageViewMode,
  languageView,
  niceCeil,
  relationGroup,
  relationSeries,
  settingAt,
  shiftNote,
  windowWords,
  type LanguageStreamIdValue,
  type LanguageViewModeValue,
} from "./language_series";

// Deviation view: ±4 warm-up SDs fill the lane; guides at ±2 SD; a value past them is emphasised.
const SD_SPAN = 4;
const SD_GUIDE = 2;

export const LANE_W = 84;
export const ROW_H = 18;
export const TURN_COL = 46;
const BAR_X = 6; // the bar's baseline inside its lane
const BAR_MAX = LANE_W - 14;
const DIM = "#4a4e55";

export interface LanguageCell {
  left: number;
  barLeft: number;
  barTop: number;
  barH: number;
  barW: number;
  hairLeft: number;
  hairW: number;
  /** Side by side: the reply's bar, right of the centre line (the message's is `bar*`). */
  bar2Left: number;
  bar2W: number;
  color: string;
  color2: string;
  title: string;
  mark: string;
  markTitle: string;
}
export interface LanguageRow {
  isTurn: boolean;
  isRule: boolean;
  turn: number;
  seq: number;
  label: string;
  top: number;
  selected: boolean;
  ruleText: string;
  cells: LanguageCell[];
}
export interface LanguageLane {
  key: string;
  short: string;
  /** The group header the lane sits under. */
  group: string;
  unit: string;
  /** Hover on the unit: what a full-width bar stands for now. */
  scaleTitle: string;
  /** The value a full-width bar stands for: the lane's highest value so far, rounded up. */
  top: number;
  explanation: string;
  color: string;
  left: number;
  focused: boolean;
}
export interface LanguageLayout {
  has: boolean;
  empty: string;
  groups: { label: string; color: string; left: number; width: number }[];
  lanes: LanguageLane[];
  rows: LanguageRow[];
  paths: { d: string; stroke: string }[];
  guides: { left: number; color: string }[];
  /** Fine lines at each lane's left edge, stronger where a group starts. */
  dividers: { left: number; color: string }[];
  /** A line above the rows; the deviation view says when its warm-up ends. */
  note: string;
  width: number;
  height: number;
  readout: { label: string; cells: { left: number; text: string; color: string }[] };
  turns: { turn: number; seq: number }[];
}

/** Each lane runs from zero to its highest value or window so far, rounded up, so it grows as a
 *  session's replies do and no bar is clipped. Every measure the lens draws is zero or above. */
function scaled(top: number, v: number): number {
  return top > 0 ? Math.max(0, Math.min(1, v / top)) : 0;
}

// The header's unit, short enough for a lane; the hover keeps the catalog's full unit.
const UNIT_SHORT: Record<string, string> = { "per 1,000 words": "per 1k words" };

function wordCount(n: number): string {
  return n.toLocaleString("en-US");
}

export function buildLanguageLayout(
  view: LanguageView | null,
  opts: {
    stream: LanguageStreamIdValue;
    selTurn: number | null;
    lane: number;
    view?: LanguageViewModeValue;
  },
): LanguageLayout {
  const empty: LanguageLayout = {
    has: false,
    empty: "",
    groups: [],
    lanes: [],
    rows: [],
    paths: [],
    guides: [],
    width: 0,
    height: 0,
    readout: { label: "", cells: [] },
    turns: [],
    dividers: [],
    note: "",
  };
  if (!view) return { ...empty, empty: "measuring this session's language…" };
  const mode = languageView(opts.stream, opts.view);
  const sides = mode === LanguageViewMode.Sides;
  const relation = opts.stream === LanguageStreamId.Relation;
  // Side by side reads the replies' and the messages' lanes; the measures view reads the turns'.
  const keys: readonly string[] = relation && !sides ? LANGUAGE_RELATION_LANES : LANGUAGE_WATCHED;
  const s =
    relation && !sides
      ? relationSeries(view, keys)
      : laneSeries(view, sides ? LanguageStreamId.Model : opts.stream, keys);
  const msgs = sides ? laneSeries(view, LanguageStreamId.User, keys) : null;
  if (!s.turns.length)
    return { ...empty, empty: "no measured turns yet — measurements land as each turn returns." };

  const lanes: LanguageLane[] = keys.map((key, i) => {
    const m = LANGUAGE_MEASURES[key];
    let high = 0;
    for (const { turn } of s.turns) {
      high = Math.max(
        high,
        s.value(key, turn) ?? 0,
        sides ? 0 : (s.window(key, turn) ?? 0),
        msgs ? (msgs.value(key, turn) ?? 0) : 0,
      );
    }
    const top = niceCeil(high);
    const rg = relation && !sides ? relationGroup(key) : null;
    return {
      key,
      short: m.short,
      unit: UNIT_SHORT[m.unit] || m.unit,
      top,
      group: rg ? rg.label : m.group === LanguageGroup.OTHER ? "" : m.group.toUpperCase(),
      scaleTitle:
        top > 0
          ? `A full ${sides ? "half " : ""}bar is ${fmt(top)} ${m.unit}: the highest value so far, rounded up. The scale grows when a value passes it.`
          : "Every value so far is zero.",
      explanation: m.explanation,
      color: rg ? rg.color : GROUP_COLOR[m.group] || GROUP_COLOR.other,
      left: TURN_COL + i * LANE_W,
      focused: i === opts.lane,
    };
  });
  const groups: LanguageLayout["groups"] = [];
  for (const lane of lanes) {
    const last = groups[groups.length - 1];
    if (last && last.label === lane.group && last.color === lane.color) last.width += LANE_W;
    else groups.push({ label: lane.group, color: lane.color, left: lane.left, width: LANE_W });
  }
  const dividers: LanguageLayout["dividers"] = lanes.map((lane, i) => ({
    left: lane.left - 3,
    color:
      i === 0 || lane.group !== lanes[i - 1].group
        ? "rgba(255,255,255,.10)"
        : "rgba(255,255,255,.045)",
  }));

  const shifts = new Map<string, LanguageView["shifts"][number]>();
  if (!sides)
    for (const sh of view.shifts)
      if (sh.stream === opts.stream) shifts.set(`${sh.turn}|${sh.measure}`, sh);
  const changesAt = new Map<number, string[]>();
  for (const c of view.changes) {
    const list = changesAt.get(c.turn) || [];
    list.push(`${c.field} ${c.old} → ${c.new}`);
    changesAt.set(c.turn, list);
  }

  const selTurn =
    opts.selTurn !== null && s.turns.some((t) => t.turn === opts.selTurn)
      ? opts.selTurn
      : s.turns[s.turns.length - 1].turn;
  const rows: LanguageRow[] = [];
  const rowTop = new Map<number, number>();
  let top = 0;
  const ruled = new Set<number>();
  for (const { turn, seq } of s.turns) {
    for (const [ct, texts] of changesAt) {
      if (!ruled.has(ct) && ct <= turn) {
        ruled.add(ct);
        rows.push({
          isTurn: false,
          isRule: true,
          turn: ct,
          seq,
          label: "",
          top,
          selected: false,
          ruleText: `${texts.join(" · ")} · turn ${ct}`,
          cells: [],
        });
        top += ROW_H;
      }
    }
    rowTop.set(turn, top);
    const cells: LanguageCell[] = lanes.map((lane) => {
      const m = LANGUAGE_MEASURES[lane.key];
      const v = s.value(lane.key, turn);
      const win = s.window(lane.key, turn);
      const sh = shifts.get(`${turn}|${lane.key}`);
      const where =
        relation && !sides
          ? "in this turn"
          : opts.stream === LanguageStreamId.User
            ? "in this message"
            : "in this reply";
      let title = sides
        ? `${m.short}: ${fmt(msgs?.value(lane.key, turn) ?? null)} ${m.unit} in the message, ${fmt(v)} in the reply.`
        : `${m.short}: ${fmt(v)} ${m.unit} ${where}.`;
      if (win !== null && !sides) title += ` Over the latest window: ${fmt(win)}.`;
      const ln = s.lane(lane.key);
      if (ln && ln.warmup_span === null && !relation) {
        const n = ln.points.length;
        title += ` Shift marks start once ${LANGUAGE_WARMUP} values have varied; this lane has ${n}.`;
      }
      const control = GROUP_CONTROL[m.group];
      const markTitle = sh
        ? shiftNote(
            lane.key,
            sh.direction,
            turn,
            control ? settingAt(view, s.seqOf(lane.key, turn), control) : null,
          )
        : "";
      const cx = lane.left + BAR_X + BAR_MAX / 2;
      const base = {
        left: lane.left + BAR_X,
        title,
        mark: sh ? (sh.direction === "up" ? "▲" : "▼") : "",
        markTitle,
        hairLeft: 0,
        hairW: 0,
        bar2Left: 0,
        bar2W: 0,
        color2: "",
      };
      if (sides) {
        const half = BAR_MAX / 2 - 1;
        const uv = msgs?.value(lane.key, turn) ?? null;
        const uw =
          uv === null || uv === 0 ? 0 : Math.max(1, Math.round(scaled(lane.top, uv) * half));
        const rw = v === null || v === 0 ? 0 : Math.max(1, Math.round(scaled(lane.top, v) * half));
        return {
          ...base,
          barLeft: cx - 1 - uw,
          barTop: 5,
          barH: 8,
          barW: uw,
          color: `${lane.color}66`,
          bar2Left: cx + 1,
          bar2W: rw,
          color2: `${lane.color}cc`,
        };
      }
      if (mode === LanguageViewMode.Deviation) {
        const dev = s.deviation(lane.key, turn);
        if (dev === null) title += ` No deviation until the warm-up ends.`;
        else title += ` ${fmtSigned(dev)} SD from the warm-up's mean.`;
        const per = BAR_MAX / 2 / SD_SPAN;
        const clamped = dev === null ? 0 : Math.max(-SD_SPAN, Math.min(SD_SPAN, dev));
        return {
          ...base,
          title,
          barLeft: cx + Math.min(0, clamped) * per,
          barTop: 5,
          barH: 8,
          barW: dev === null ? 0 : Math.max(1, Math.round(Math.abs(clamped) * per)),
          color: dev !== null && Math.abs(dev) >= SD_GUIDE ? lane.color : `${lane.color}55`,
        };
      }
      if (mode === LanguageViewMode.Ribbons) {
        const ww = win === null ? 0 : Math.round(scaled(lane.top, win) * BAR_MAX);
        const vw =
          v === null ? 0 : Math.max(v === 0 ? 0 : 1, Math.round(scaled(lane.top, v) * BAR_MAX));
        return {
          ...base,
          barLeft: cx - ww / 2,
          barTop: 0,
          barH: ROW_H,
          barW: ww,
          color: `${lane.color}33`,
          hairLeft: cx - vw / 2,
          hairW: vw,
        };
      }
      if (relation && lane.key === "window_lsm" && v === null) {
        // Style match before each side's window holds its minimum: the shorter side's progress.
        const seqAt = s.seqOf(lane.key, turn) ?? seq;
        const mw = windowWords(view, LanguageStreamId.User, seqAt);
        const rw = windowWords(view, LanguageStreamId.Model, seqAt);
        const shorter = Math.min(mw, rw);
        return {
          ...base,
          title: `${m.short}: needs ${wordCount(LANGUAGE_LSM_MIN_WORDS)} words from each side; so far the messages have ${wordCount(mw)}, the replies ${wordCount(rw)}.`,
          barLeft: lane.left + BAR_X,
          barTop: 5,
          barH: 8,
          barW:
            shorter === 0
              ? 0
              : Math.max(1, Math.round(Math.min(1, shorter / LANGUAGE_LSM_MIN_WORDS) * BAR_MAX)),
          color: `${lane.color}26`,
        };
      }
      return {
        ...base,
        barLeft: lane.left + BAR_X,
        barTop: 5,
        barH: 8,
        barW: v === null || v === 0 ? 0 : Math.max(1, Math.round(scaled(lane.top, v) * BAR_MAX)),
        color: sh ? lane.color : v === 0 ? DIM : `${lane.color}88`,
      };
    });
    rows.push({
      isTurn: true,
      isRule: false,
      turn,
      seq,
      label: `t${turn}`,
      top,
      selected: turn === selTurn,
      ruleText: "",
      cells,
    });
    top += ROW_H;
  }

  const guides: LanguageLayout["guides"] = [];
  if (mode === LanguageViewMode.Deviation) {
    const per = BAR_MAX / 2 / SD_SPAN;
    for (const lane of lanes) {
      const cx = lane.left + BAR_X + BAR_MAX / 2;
      guides.push(
        { left: cx, color: "#33373d" },
        { left: cx - SD_GUIDE * per, color: "#2a2d33" },
        { left: cx + SD_GUIDE * per, color: "#2a2d33" },
      );
    }
  }
  if (sides)
    for (const lane of lanes)
      guides.push({ left: lane.left + BAR_X + BAR_MAX / 2, color: "#33373d" });
  const paths =
    mode !== LanguageViewMode.Bars
      ? []
      : lanes
          .filter((lane) => lane.top > 0)
          .map((lane) => {
            const pts = s.turns
              .map(({ turn }) => ({
                win: s.window(lane.key, turn),
                y: (rowTop.get(turn) ?? 0) + ROW_H / 2,
              }))
              .filter((p): p is { win: number; y: number } => p.win !== null);
            const d = pts
              .map(
                (p, i) =>
                  `${i ? "L" : "M"}${(lane.left + BAR_X + scaled(lane.top, p.win) * BAR_MAX).toFixed(1)} ${p.y}`,
              )
              .join(" ");
            return { d, stroke: lane.color };
          })
          .filter((p) => p.d);

  const selSeq = s.turns.find((t) => t.turn === selTurn)?.seq ?? 0;
  const readoutCells = lanes.map((lane) => {
    const v =
      mode === LanguageViewMode.Deviation
        ? s.deviation(lane.key, selTurn)
        : s.value(lane.key, selTurn);
    const sh = shifts.get(`${selTurn}|${lane.key}`);
    let text = `${mode === LanguageViewMode.Deviation ? fmtSigned(v) : fmt(v)}${sh ? (sh.direction === "up" ? " ▲" : " ▼") : ""}`;
    let quiet = v === 0 || v === null;
    if (sides) {
      const uv = msgs?.value(lane.key, selTurn) ?? null;
      text = `${fmt(uv)} · ${fmt(v)}`;
      quiet = !uv && !v;
    } else if (relation && lane.key === "window_lsm" && v === null) {
      const at = s.seqOf(lane.key, selTurn) ?? selSeq;
      text = `${wordCount(Math.min(windowWords(view, LanguageStreamId.User, at), windowWords(view, LanguageStreamId.Model, at)))} of ${wordCount(LANGUAGE_LSM_MIN_WORDS)}`;
    }
    return { left: lane.left, text, color: sh ? lane.color : quiet ? DIM : "#d7dade" };
  });

  let note = "";
  if (
    mode === LanguageViewMode.Deviation &&
    lanes.every((l) => s.lane(l.key)?.warmup_span == null)
  ) {
    const n = Math.max(0, ...lanes.map((l) => s.lane(l.key)?.points.length ?? 0));
    const unit = opts.stream === LanguageStreamId.User ? "messages" : "replies";
    note = `Deviation starts when a lane's warm-up ends: ${LANGUAGE_WARMUP} ${unit} whose values vary. This session has ${n} so far.`;
  }
  if (sides)
    note =
      "Each lane: the message left of the centre line, the reply right of it, on one scale. The readout reads message · reply.";

  return {
    has: true,
    empty: "",
    groups,
    lanes,
    rows,
    paths,
    guides,
    dividers,
    note,
    width: TURN_COL + lanes.length * LANE_W,
    height: top,
    readout: { label: `t${selTurn}`, cells: readoutCells },
    turns: s.turns,
  };
}
