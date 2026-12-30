// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The input bar's state and keys, per pane (sprint 259; plan PLAN-2026-11-04-shell-to-react-r5.md,
// C1). Moved from reveal_component.ts (`_barKey`, the pane's `pv`, `slashSel`, `hist`, `histAt`,
// `histDraft`; UI sprints 141, 164, 165).
//
// Each pane keeps its own draft, so a keystroke in one pane never shows in another. The bar is
// keyed by its pane, not by where a page puts it (design D90: the prompt is in every view), so the
// panes view, the meta view and later the editor view can each mount one for any pane.
//
// ↵ sends; ⇧↵ and ⌥↵ make a new line; ↵ while an input method composes finishes the composition;
// ↑ on the first line and ↓ on the last walk the pane's sent lines, back to the draft; Tab
// completes a command name; a command's choices open with the current one highlighted, which is no
// pick: ↵ then sends the line as typed. With the choices open, ↑ ↓ move from the highlighted or
// lit row, ↑ from the bar enters the menu at the row nearest the bar, ↓ off the bottom returns to
// the bar, ↵ picks an arrowed row, Escape returns.

import type { SlashCatalogEntry } from "../../controller";
import { createStore } from "../store";
import { CHOICE_NOTES } from "../control_notes";
import { slashRows, tabComplete, type SlashRow } from "./slash_menu";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import { InputChipRemovedHow, InputChipRemovedKind, Signal } from "../../vocabulary/signals.gen";

export interface Chip {
  kind: "file" | "folder" | "lines";
  label: string;
  ref: string;
  span?: number[];
  text?: string;
}

export const chipKindName = (kind: Chip["kind"]): InputChipRemovedKind =>
  kind === "lines"
    ? InputChipRemovedKind.RANGE
    : kind === "folder"
      ? InputChipRemovedKind.FOLDER
      : InputChipRemovedKind.FILE;

export interface PaneInput {
  text: string;
  chips: Chip[];
  slashSel: number | null;
  slashMoved: boolean;
  hist: string[];
  histAt: number | null;
  histDraft: string;
}

export const EMPTY_INPUT: PaneInput = {
  text: "",
  chips: [],
  slashSel: null,
  slashMoved: false,
  hist: [],
  histAt: null,
  histDraft: "",
};
const HIST_MAX = 200;

interface Controller {
  commands?: {
    slashCatalog?(): SlashCatalogEntry[];
    submitLine?(line: string, attachments?: Chip[], onRefused?: () => void): unknown;
  };
}
interface Vm {
  get?(paneId: number): Controller | null;
  setActive?(paneId: number): void;
  submitLine?(line: string): unknown;
}
const vm = () => (window as unknown as { __vm?: Vm }).__vm;

interface Shared {
  store: ReturnType<typeof createStore<{ panes: Record<number, PaneInput> }>>;
  titleOf: { current: (paneId: number) => string };
  endSessionOpener: { current: (title: string) => void };
}
const KEY = "__substrateInputBar";
const scope = globalThis as unknown as Record<string, Shared | undefined>;
const shared: Shared =
  scope[KEY] ??
  (scope[KEY] = {
    store: createStore<{ panes: Record<number, PaneInput> }>({ panes: {} }),
    titleOf: { current: (paneId) => "pane-" + paneId },
    endSessionOpener: { current: () => undefined },
  });

export const inputBar = shared.store;

export function setTitleOf(fn: (paneId: number) => string): () => void {
  shared.titleOf.current = fn;
  return () => {
    if (shared.titleOf.current === fn) shared.titleOf.current = (paneId) => "pane-" + paneId;
  };
}

export function setEndSessionOpener(fn: (title: string) => void): () => void {
  shared.endSessionOpener.current = fn;
  return () => {
    if (shared.endSessionOpener.current === fn) shared.endSessionOpener.current = () => undefined;
  };
}

export function paneInput(paneId: number): PaneInput {
  return inputBar.getSnapshot().panes[paneId] ?? EMPTY_INPUT;
}

function patch(paneId: number, p: Partial<PaneInput>): void {
  const retyped = p.text === undefined ? {} : { slashMoved: false };
  inputBar.set((s) => ({
    panes: { ...s.panes, [paneId]: { ...(s.panes[paneId] ?? EMPTY_INPUT), ...retyped, ...p } },
  }));
}

export function catalogFor(paneId: number): SlashCatalogEntry[] {
  const ctl = vm()?.get?.(paneId);
  return ctl?.commands && typeof ctl.commands.slashCatalog === "function"
    ? ctl.commands.slashCatalog()
    : [];
}

export function rowsFor(paneId: number): SlashRow[] {
  return slashRows(paneInput(paneId).text, catalogFor(paneId), CHOICE_NOTES);
}

export function litChoice(paneId: number): number | null {
  const { text, slashSel, slashMoved } = paneInput(paneId);
  if (slashSel !== null || slashMoved || !/^\/\S+\s+$/.test(text)) return slashSel;
  const at = rowsFor(paneId).findIndex((row) => row.current);
  return at < 0 ? null : at;
}

export function setText(paneId: number, text: string): void {
  patch(paneId, { text, histAt: null, slashSel: null });
}

export function addChip(paneId: number, chip: Chip): boolean {
  const chips = paneInput(paneId).chips;
  if (
    chips.some(
      (c) =>
        c.kind === chip.kind &&
        c.ref === chip.ref &&
        JSON.stringify(c.span ?? []) === JSON.stringify(chip.span ?? []),
    )
  )
    return false;
  patch(paneId, { chips: [...chips, chip] });
  return true;
}

export function removeChip(paneId: number, index: number, how: InputChipRemovedHow): void {
  const chips = paneInput(paneId).chips;
  const chip = chips[index];
  if (!chip) return;
  patch(paneId, { chips: chips.filter((_, k) => k !== index) });
  emitSignal(
    Signal.INPUT_CHIP_REMOVED,
    { kind: chipKindName(chip.kind), how },
    { pane_id: paneId },
  );
}

export function restoreDraft(paneId: number, line: string, chips: Chip[]): void {
  const now = paneInput(paneId);
  if (now.text || now.chips.length) return;
  patch(paneId, { text: line, chips });
  emitSignal(Signal.INPUT_DRAFT_RESTORED, { chips: chips.length }, { pane_id: paneId });
}

function submit(paneId: number, line: string, chips: Chip[] = []): void {
  const v = vm();
  if (!v) return;
  if (typeof v.setActive === "function") v.setActive(paneId);
  const ctl = typeof v.get === "function" ? v.get(paneId) : null;
  if (ctl?.commands && typeof ctl.commands.submitLine === "function")
    ctl.commands.submitLine(line, chips, () => restoreDraft(paneId, line, chips));
  else if (typeof v.submitLine === "function") v.submitLine(line);
}

export function pickRow(paneId: number, row: SlashRow): void {
  if ("fill" in row.action) {
    patch(paneId, { text: row.action.fill, slashSel: null });
    return;
  }
  patch(paneId, { text: "", slashSel: null });
  if (row.action.send === "/exit") {
    shared.endSessionOpener.current(shared.titleOf.current(paneId));
    return;
  }
  submit(paneId, row.action.send);
}

interface KeyEventLike {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean };
  isComposing?: boolean;
  preventDefault(): void;
  target: EventTarget | null;
}

function arrowedRow(key: string, from: number | null, rows: number): number | null {
  const at = from !== null && from < rows ? from : null;
  if (key === "ArrowUp") return at === null ? rows - 1 : Math.max(0, at - 1);
  return at === null || at + 1 >= rows ? null : at + 1;
}

export function barKey(paneId: number, ev: KeyEventLike): void {
  if (ev.isComposing || ev.nativeEvent?.isComposing || ev.keyCode === 229) return;
  const pane = paneInput(paneId);
  const plain = !ev.shiftKey && !ev.altKey && !ev.metaKey && !ev.ctrlKey;
  if (ev.key === "Tab" && plain && /^\/\S*$/.test(pane.text)) {
    ev.preventDefault();
    const done = tabComplete(pane.text, catalogFor(paneId));
    if (done !== null) patch(paneId, { text: done, slashSel: null });
    return;
  }
  const choices = rowsFor(paneId).filter((r) => r.choice);
  if (choices.length && plain && ["ArrowUp", "ArrowDown", "Enter", "Escape"].includes(ev.key)) {
    const sel = pane.slashSel !== null && pane.slashSel < choices.length ? pane.slashSel : null;
    if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
      ev.preventDefault();
      const slashSel = arrowedRow(ev.key, litChoice(paneId), choices.length);
      patch(paneId, { slashSel, slashMoved: true });
      return;
    }
    if (ev.key === "Enter" && sel !== null) {
      ev.preventDefault();
      patch(paneId, { slashSel: null });
      pickRow(paneId, choices[sel]);
      return;
    }
    if (ev.key === "Escape" && sel !== null) {
      ev.preventDefault();
      patch(paneId, { slashSel: null });
      return;
    }
  }
  if (ev.key === "Enter" && plain) {
    ev.preventDefault();
    const line = pane.text.trim();
    if (!line) return;
    const chips = line.startsWith("/") && !line.startsWith("//") ? [] : pane.chips;
    patch(paneId, {
      text: "",
      hist: [...pane.hist, line].slice(-HIST_MAX),
      histAt: null,
      histDraft: "",
      ...(chips.length ? { chips: [] } : {}),
    });
    submit(paneId, line, chips);
    return;
  }
  const el = ev.target as HTMLTextAreaElement | null;
  if (
    ev.key === "Backspace" &&
    plain &&
    el &&
    el.selectionStart === 0 &&
    el.selectionEnd === 0 &&
    !String(el.value || "") &&
    pane.chips.length
  ) {
    ev.preventDefault();
    removeChip(paneId, pane.chips.length - 1, InputChipRemovedHow.BACKSPACE);
    return;
  }
  if (
    !plain ||
    !el ||
    typeof el.selectionStart !== "number" ||
    el.selectionStart !== el.selectionEnd
  )
    return;
  const text = String(el.value || "");
  if (
    ev.key === "ArrowUp" &&
    !text.slice(0, el.selectionStart).includes("\n") &&
    pane.hist.length
  ) {
    const at = pane.histAt === null ? pane.hist.length : pane.histAt;
    if (at === 0) return;
    ev.preventDefault();
    patch(paneId, {
      text: pane.hist[at - 1],
      histAt: at - 1,
      histDraft: pane.histAt === null ? pane.text : pane.histDraft,
    });
    return;
  }
  if (
    ev.key === "ArrowDown" &&
    pane.histAt !== null &&
    !text.slice(el.selectionEnd).includes("\n")
  ) {
    ev.preventDefault();
    const next = pane.histAt + 1;
    if (next >= pane.hist.length)
      patch(paneId, { text: pane.histDraft, histAt: null, histDraft: "" });
    else patch(paneId, { text: pane.hist[next], histAt: next });
  }
}
