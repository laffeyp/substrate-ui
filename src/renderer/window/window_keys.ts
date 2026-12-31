// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's keys (sprint 326; plan PLAN-2026-11-04-shell-to-react-r5.md, E3, F336): which action
// a key press takes, given where the focus is and what is open. Moved from reveal_component.ts's
// keydown handler and boot.ts's Ctrl+C listener; the caller runs the action.
//
// F336: boot.ts read Ctrl+C and ⌘C alike, so on macOS ⌘C in an empty prompt interrupted the turn
// instead of copying; ⌘C is the system's copy and no key here. Ctrl+C in a text box with no
// selection interrupts the focused pane's turn (boot.ts held pane 1's controller, so it
// interrupted pane 1's).
//
// In order: on the records page the arrows and ↵ walk the list; on a focused pane with no session
// they work its picker without a click in its path box; in the language lens they walk turns and
// lanes; then the ⌘ keys; then Escape, which closes the innermost open thing or interrupts a
// running turn (⇧Esc softly: stop after this tool); then Ctrl+C.
//
// Sprint 406 (roadmap 2026-11-09-code-editor r6, R1): ⌘⇧E goes to the editor view and back. Sprint
// 447 (the Architect, 2026-11-10: Escape "should actually interrupt the model always"): in the
// editor Escape is the pane's Escape, the close cascade and then the interrupt; it no longer leaves
// the editor.
//
// Sprint 457 (roadmap r13 E10.4): with the right-click menu open, Escape closes it before anything
// else, so it never interrupts a turn, and the arrows and ↵ are the menu's.

import { TurnInterruptedTier } from "../vocabulary/signals.gen";
export interface KeyLike {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export interface KeyContext {
  typing: boolean;
  targetTyping: boolean;
  caretOnly: boolean;
  surface: "records" | "assay" | "studio" | null;
  revealed: boolean;
  editor: boolean;
  vimCode?: boolean;
  editorTerminal?: boolean;
  editorTree?: boolean;
  editorCode?: boolean;
  pickerFocused: boolean;
  languageTurns: boolean;
  findOpen: boolean;
  dialogOpen: boolean;
  cardOpen: boolean;
  running: boolean;
  menuOpen?: boolean;
}

export type KeyAction =
  | { kind: "records" }
  | { kind: "picker" }
  | { kind: "language" }
  | { kind: "toggle-meta" }
  | { kind: "toggle-tools" }
  | { kind: "toggle-thinking" }
  | { kind: "split"; dir: "right" | "down" }
  | { kind: "focus-pane"; pane: number }
  | { kind: "toggle-find" }
  | { kind: "settings" }
  | { kind: "toggle-assays" }
  | { kind: "toggle-editor" }
  | { kind: "add-selection" }
  | { kind: "editor-find"; field: "query" | "replace" }
  | { kind: "editor-search" }
  | { kind: "tree-find" }
  | { kind: "quick-open" }
  | { kind: "command-palette" }
  | { kind: "fold-editor"; column: "left" | "right" | "bottom" }
  | { kind: "editor-split"; dir: "right" | "down" }
  | { kind: "reveal-rate"; dir: "up" | "down"; channel: "reply" | "thinking" }
  | { kind: "reveal-flow"; op: "hold" | "head" }
  | { kind: "menu" }
  | { kind: "close-menu" }
  | { kind: "close-find" }
  | { kind: "close-dialog" }
  | { kind: "close-cards" }
  | { kind: "close-surface" }
  | { kind: "interrupt"; tier: TurnInterruptedTier };

export const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter"];

export function windowKey(ev: KeyLike, ctx: KeyContext): KeyAction | null {
  if (ctx.menuOpen && !ev.metaKey && !ev.ctrlKey) {
    if (ev.key === "Escape") return { kind: "close-menu" };
    if (ev.key === "ArrowUp" || ev.key === "ArrowDown" || ev.key === "Enter")
      return { kind: "menu" };
  }
  const quiet = !ctx.dialogOpen && !ctx.findOpen;
  const listKey = (ARROWS.includes(ev.key) || ev.key === "Escape") && !ev.metaKey && !ev.ctrlKey;
  if (listKey && ev.key !== "Escape" && !ctx.typing && ctx.surface === "records" && quiet)
    return { kind: "records" };
  if (listKey && !ctx.typing && ctx.pickerFocused && !ctx.revealed && !ctx.surface && quiet)
    return { kind: "picker" };
  if (
    ARROWS.includes(ev.key) &&
    ctx.revealed &&
    ctx.languageTurns &&
    !ctx.surface &&
    !ctx.targetTyping &&
    !ev.metaKey &&
    !ev.ctrlKey
  )
    return { kind: "language" };

  const cmd = ev.metaKey && !ev.ctrlKey;
  const plainCmd = cmd && !ev.shiftKey && !ev.altKey;
  const key = ev.key.toLowerCase();
  const bracket = ev.code === "BracketRight" ? "up" : ev.code === "BracketLeft" ? "down" : null;
  if (!ctx.editor && cmd && !ev.altKey && bracket)
    return { kind: "reveal-rate", dir: bracket, channel: ev.shiftKey ? "thinking" : "reply" };
  if (!ctx.editor && cmd && !ev.altKey && ev.code === "Period")
    return { kind: "reveal-flow", op: ev.shiftKey ? "head" : "hold" };
  if (plainCmd && key === "m") return { kind: "toggle-meta" };
  if (plainCmd && key === "e") return { kind: "toggle-tools" };
  if (plainCmd && key === "t") return { kind: "toggle-thinking" };
  if (cmd && ev.shiftKey && !ev.altKey && key === "e") return { kind: "toggle-editor" };
  if (ctx.editor && cmd && ev.altKey && !ev.shiftKey && ev.code === "KeyL")
    return { kind: "fold-editor", column: "left" };
  if (ctx.editor && cmd && ev.altKey && !ev.shiftKey && ev.code === "KeyR")
    return { kind: "fold-editor", column: "right" };
  if (ctx.editor && plainCmd && key === "j") return { kind: "fold-editor", column: "bottom" };
  if (ev.metaKey && key === "d")
    return ctx.editor
      ? { kind: "editor-split", dir: ev.shiftKey ? "down" : "right" }
      : { kind: "split", dir: ev.shiftKey ? "down" : "right" };
  if (ctx.editor && ctx.editorTree && cmd && ev.altKey && !ev.shiftKey && ev.code === "KeyF")
    return { kind: "tree-find" };
  if (ctx.editor && plainCmd && key === "p") return { kind: "quick-open" };
  if (cmd && ev.shiftKey && !ev.altKey && ev.code === "KeyP") return { kind: "command-palette" };
  if (ctx.editor && cmd && ev.shiftKey && !ev.altKey && ev.code === "KeyF")
    return { kind: "editor-search" };
  if (
    ctx.editor &&
    ctx.editorCode &&
    ev.altKey &&
    !ev.metaKey &&
    !ev.ctrlKey &&
    !ev.shiftKey &&
    ev.code === "KeyA"
  )
    return { kind: "add-selection" };
  if (ctx.editor && !ctx.editorTerminal && cmd && !ev.shiftKey && ev.code === "KeyF")
    return { kind: "editor-find", field: ev.altKey ? "replace" : "query" };
  if (ev.metaKey && key === "f") return { kind: "toggle-find" };
  if (ev.metaKey && ev.key === ",") return { kind: "settings" };
  if (cmd && ev.shiftKey && !ev.altKey && ev.code === "KeyA") return { kind: "toggle-assays" };
  const digit = /^Digit([1-8])$/.exec(ev.code ?? "");
  if (plainCmd && digit) return { kind: "focus-pane", pane: Number(digit[1]) };

  if (ev.key === "Escape") {
    if (ctx.findOpen) return { kind: "close-find" };
    if (ctx.dialogOpen) return { kind: "close-dialog" };
    if (ctx.cardOpen) return { kind: "close-cards" };
    if (ctx.surface) return { kind: "close-surface" };
    if (ctx.editor && ctx.vimCode) return null;
    return ctx.running
      ? {
          kind: "interrupt",
          tier: ev.shiftKey ? TurnInterruptedTier.SOFT : TurnInterruptedTier.HARD,
        }
      : null;
  }
  if (ev.ctrlKey && !ev.metaKey && key === "c" && ctx.typing && ctx.caretOnly)
    return { kind: "interrupt", tier: TurnInterruptedTier.HARD };
  return null;
}
