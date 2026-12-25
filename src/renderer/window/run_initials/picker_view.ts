// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a pane's picker shows: one screen at a time, the workspace, then the model, then the
// GUIDANCE, LENGTH and TONE lines, and the hint in the path box. A line is lit while it is the one
// the keys work, and grey until the one before it is done.

import type { ChoiceRowView, ModelRowView, PickerScreen, PickerView } from "../../app/state/picker";
import { PaneDrawnPickerLine } from "../../vocabulary/signals.gen";
import type { AppPane } from "../app_state";
import {
  GUIDANCE_OPTIONS,
  LENGTH_DEFAULT_AT,
  LENGTH_OPTIONS,
  TONE_DEFAULT_AT,
  TONE_OPTIONS,
  type ChoiceOption,
  type ValueOption,
} from "./control_lines";
import { litModelRow, type ModelColumnRow } from "./model_column";
import type { PickerActions } from "./picker_actions";
import type { PickerKey } from "./picker_keys";
import type { WorkspaceColumnRow } from "./workspace_column";
import { within } from "./workspace_rows";

type LineView = PickerView["lines"][number];

export interface PickerParts {
  workspaceRows: WorkspaceColumnRow[];
  modelRows: ModelColumnRow[];
  paneWidth: number;
  actions: PickerActions;
  onKey: (event: PickerKey) => void;
}

interface ValueLine {
  key: PaneDrawnPickerLine.LENGTH | PaneDrawnPickerLine.TONE;
  head: string;
  options: ValueOption[];
  at: number;
  chosen: string | undefined;
  pick: (option: ValueOption) => void;
}

const NARROW = 480;
const LIT = "#e2e5e9";
const LIVE = "#b9bec5";
const HEAD = "#62676f";
const GREY = "#4a4e55";
const LIT_ROW = "#2e3138";

const HINT: Record<PaneDrawnPickerLine, string> = {
  [PaneDrawnPickerLine.WS]: "↑↓ moves · ⇧↵ opens · ↵ picks the folder",
  [PaneDrawnPickerLine.MODEL]: "↑↓ moves · ⇧↵ opens · ↵ picks the model · esc back",
  [PaneDrawnPickerLine.GUIDANCE]: "← → moves · ↵ picks the guidance · esc back to models",
  [PaneDrawnPickerLine.LENGTH]: "← → moves · ↵ picks the length · esc back to guidance",
  [PaneDrawnPickerLine.TONE]: "← → moves · ↵ picks the tone and starts · esc back to length",
};

const isOpen = (pane: AppPane, line: PaneDrawnPickerLine): boolean =>
  !!pane.armed && pane.pickerHalf === line;

const SCREEN: Record<PaneDrawnPickerLine, PickerScreen> = {
  [PaneDrawnPickerLine.WS]: "ws",
  [PaneDrawnPickerLine.MODEL]: "model",
  [PaneDrawnPickerLine.GUIDANCE]: "guidance",
  [PaneDrawnPickerLine.LENGTH]: "guidance",
  [PaneDrawnPickerLine.TONE]: "guidance",
};

function greyModelRow(row: ModelColumnRow): ModelRowView {
  return {
    ...row,
    color: GREY,
    bg: "transparent",
    cursor: "default",
    pick: () => undefined,
    toggleExpand: () => undefined,
    liveRow: false,
    greyRow: true,
    lit: "0",
  };
}

function modelRowViews(pane: AppPane, rows: ModelColumnRow[]): ModelRowView[] {
  if (!pane.armed) return rows.map(greyModelRow);
  const litAt = isOpen(pane, PaneDrawnPickerLine.MODEL) ? litModelRow(pane, rows) : -1;
  return rows.map((row, at) =>
    at === litAt ? { ...row, color: LIT, bg: LIT_ROW, lit: "1" } : row,
  );
}

function choiceRow(
  option: ChoiceOption,
  look: { isLive: boolean; isLit: boolean; isPicked: boolean },
  pick: () => void,
): ChoiceRowView {
  return {
    label: option.label,
    meta: option.meta,
    lit: look.isLit ? "1" : "0",
    live: look.isLive,
    grey: !look.isLive,
    color: look.isLit || look.isPicked ? LIT : LIVE,
    greyColor: look.isPicked ? LIT : GREY,
    bg: look.isLit ? LIT_ROW : "transparent",
    pick,
  };
}

function guidanceLine(pane: AppPane, actions: PickerActions): LineView {
  const isLive = isOpen(pane, PaneDrawnPickerLine.GUIDANCE);
  const isDone = isOpen(pane, PaneDrawnPickerLine.LENGTH) || isOpen(pane, PaneDrawnPickerLine.TONE);
  const at = pane.guidanceSel ?? 0;
  const liveNote = GUIDANCE_OPTIONS[within(at, GUIDANCE_OPTIONS.length)].meta;
  return {
    key: PaneDrawnPickerLine.GUIDANCE,
    head: "GUIDANCE",
    headColor: isLive ? HEAD : GREY,
    rows: GUIDANCE_OPTIONS.map((option, index) =>
      choiceRow(
        option,
        {
          isLive,
          isLit: isLive && index === at,
          isPicked: isDone && (pane.guidance ?? null) === option.level,
        },
        () => actions.pickGuidance(pane.id, option),
      ),
    ),
    noteClass: "",
    noteColor: HEAD,
    note: isLive ? liveNote : "",
  };
}

function valueLine(pane: AppPane, line: ValueLine): LineView {
  const isLive = isOpen(pane, line.key);
  const at = within(line.at, line.options.length);
  return {
    key: line.key,
    head: line.head,
    headColor: isLive ? HEAD : GREY,
    rows: line.options.map((option, index) =>
      choiceRow(
        option,
        {
          isLive,
          isLit: isLive && index === at,
          isPicked: !isLive && line.chosen === option.value,
        },
        () => line.pick(option),
      ),
    ),
    noteClass: "",
    noteColor: HEAD,
    note: isLive ? line.options[at].meta : "",
  };
}

function controlLines(pane: AppPane, actions: PickerActions): LineView[] {
  return [
    guidanceLine(pane, actions),
    valueLine(pane, {
      key: PaneDrawnPickerLine.LENGTH,
      head: "LENGTH",
      options: LENGTH_OPTIONS,
      at: pane.lengthSel ?? LENGTH_DEFAULT_AT,
      chosen: pane.length,
      pick: (option) => actions.pickLength(pane.id, option),
    }),
    valueLine(pane, {
      key: PaneDrawnPickerLine.TONE,
      head: "TONE",
      options: TONE_OPTIONS,
      at: pane.toneSel ?? TONE_DEFAULT_AT,
      chosen: pane.tone,
      pick: (option) => actions.pickTone(pane.id, option),
    }),
  ];
}

export function pickerView(pane: AppPane, parts: PickerParts): PickerView {
  const { workspaceRows, actions } = parts;
  const roomUnderRows = parts.paneWidth < NARROW ? 0 : 93;
  return {
    screen: SCREEN[pane.armed ? pane.pickerHalf : PaneDrawnPickerLine.WS],
    wsListH: (9.5 * 2.1 + workspaceRows.length * 11.5 * 2.1 + roomUnderRows).toFixed(2) + "px",
    wsRows: workspaceRows,
    modelArmed: pane.armed ? "1" : "0",
    modelHeadColor: pane.armed ? HEAD : GREY,
    modelRows: modelRowViews(pane, parts.modelRows),
    lines: controlLines(pane, actions),
    wsQ: pane.wsQ,
    wsPlaceholder: HINT[pane.armed ? pane.pickerHalf : PaneDrawnPickerLine.WS],
    onWsQ: (event) => actions.typePath(pane.id, event.target.value),
    onWsKey: (event) => parts.onKey(event as PickerKey),
  };
}
