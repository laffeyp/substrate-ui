// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Which dialog the window shows (sprint 214; plan PLAN-2026-11-04-shell-to-react-r5.md, B1).
//
// One dialog at a time: settings, the end-session confirm for a named session, the command palette
// or the keyboard shortcuts. App opens them (⌘,, the menu's Settings…, /exit, ⇧⌘P, Help ▸ Keyboard
// Shortcuts) and reads `dialogOpen()` for the Escape order and the keys it leaves alone while a
// dialog is up; src/renderer/window/Dialogs.tsx draws them and closes them. The palette and the
// shortcuts take the cursor, which goes back where it was when they close.
// The export dialog (19f) is drawn as the old page drew it; nothing in the window opens it, as
// before. Sprint 216 had dropped it, which a refactor may not do; sprint 334 restored it
// (BLACKBOARD, 2026-11-05 failure entry).

import type { Command } from "../../shared/commands";
import { deepActive } from "../surface/context_menu";
import { createStore } from "../surface/store";
import { clearNote } from "../surface/viewer_settings";
import { emit } from "../instrumentation/signal_emitter";
import { DialogClosedOutcome, Signal } from "../vocabulary/signals.gen";

export type DialogState =
  | { open: null }
  | { open: "settings" }
  | { open: "export" }
  | { open: "end-session"; title: string }
  | {
      open: "command-palette";
      paneId: number;
      commands: readonly Command[];
      returnTo: HTMLElement | null;
    }
  | { open: "keyboard-shortcuts"; returnTo: HTMLElement | null };

const KEY = "__substrateDialogs";
const scope = globalThis as unknown as Record<
  string,
  ReturnType<typeof createStore<DialogState>> | undefined
>;
export const dialogs = scope[KEY] ?? (scope[KEY] = createStore<DialogState>({ open: null }));

function open(next: Exclude<DialogState, { open: null }>): void {
  dialogs.set(next);
  emit(Signal.DIALOG_OPENED, { dialog: next.open });
}

export function openSettings(): void {
  open({ open: "settings" });
}

export function openExport(): void {
  open({ open: "export" });
}

export function openEndSession(title: string): void {
  open({ open: "end-session", title });
}

export function openCommandPalette(paneId: number, commands: readonly Command[]): void {
  if (dialogs.getSnapshot().open === "command-palette") return;
  open({ open: "command-palette", paneId, commands, returnTo: deepActive() });
  emit(Signal.COMMAND_PALETTE_OPENED, {}, { pane_id: paneId });
}

export function openKeyboardShortcuts(): void {
  if (dialogs.getSnapshot().open === "keyboard-shortcuts") return;
  open({ open: "keyboard-shortcuts", returnTo: deepActive() });
  emit(Signal.KEYBOARD_SHORTCUTS_OPENED, {});
}

export function closeDialog(outcome: DialogClosedOutcome): void {
  const shown = dialogs.getSnapshot();
  const was = shown.open;
  if (was === "settings") clearNote();
  dialogs.set({ open: null });
  if (was !== null) emit(Signal.DIALOG_CLOSED, { dialog: was, outcome });
  if ("returnTo" in shown) shown.returnTo?.focus({ preventScroll: true });
}

export function runFromPalette(id: string): void {
  const shown = dialogs.getSnapshot();
  if (shown.open !== "command-palette") return;
  emit(Signal.COMMAND_PALETTE_RAN, { id }, { pane_id: shown.paneId });
  closeDialog(DialogClosedOutcome.CONFIRMED);
  const { native } = window as unknown as { native?: { runMenuItem?: (id: string) => void } };
  native?.runMenuItem?.(id);
}

export function dialogOpen(): boolean {
  return dialogs.getSnapshot().open !== null;
}
