// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The focused group's save, undo, find and buffer, for the menu, the keys and the inspector.

import type { FindChange, FindSpec } from "./codemirror/find";
import { editor } from "./editor_pane_state";
import { sendCommand } from "../surface/menu_commands";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import {
  EditorFileSavedCommand,
  EditorKeyRefusedReason,
  Signal,
  UndoRoutedTo,
} from "../vocabulary/signals.gen";
import type { BindingHooks } from "./codemirror/key_bindings";
import type { BufferHandle } from "../app/editor/buffers";

let activeFind: {
  set(spec: FindSpec, how: FindChange): void;
  step(back: boolean): void;
  replace(all: boolean): void;
  focusCode(): void;
} | null = null;
export const find = {
  set: (spec: FindSpec, how: FindChange) => {
    editor.set({ find: spec });
    activeFind?.set(spec, how);
  },
  step: (back: boolean) => activeFind?.step(back),
  replace: (all: boolean) => activeFind?.replace(all),
  focusCode: () => activeFind?.focusCode(),
};

let activeSave: ((command: EditorFileSavedCommand) => void) | null = null;
export const HOOKS: BindingHooks = {
  leave: () => sendCommand("leave-editor"),
  mode: (mode) => {
    if (editor.getSnapshot().mode !== mode) editor.set({ mode });
  },
  help: () => editor.set({ nanoHelp: !editor.getSnapshot().nanoHelp }),
  save: (command) =>
    activeSave?.(
      command === "vim_w" ? EditorFileSavedCommand.VIM_W : EditorFileSavedCommand.NANO_SAVE,
    ),
};
export const SAVE_KEY: Record<EditorFileSavedCommand, string> = {
  [EditorFileSavedCommand.MENU_S]: "Meta+s",
  [EditorFileSavedCommand.VIM_W]: ":w",
  [EditorFileSavedCommand.NANO_SAVE]: "Control+o",
};

export function requestSave(paneId: number): void {
  if (activeSave) activeSave(EditorFileSavedCommand.MENU_S);
  else
    emitSignal(
      Signal.EDITOR_KEY_REFUSED,
      { key: SAVE_KEY[EditorFileSavedCommand.MENU_S], reason: EditorKeyRefusedReason.NO_FILE },
      { pane_id: paneId },
    );
}

export let historyStep: ((back: boolean) => string | null) | null = null;
export function setHistoryStep(fn: ((back: boolean) => string | null) | null): void {
  historyStep = fn;
}
let activeUndo: ((direction: "undo" | "redo") => UndoRoutedTo) | null = null;
export function routeUndo(direction: "undo" | "redo"): UndoRoutedTo {
  return activeUndo ? activeUndo(direction) : UndoRoutedTo.NONE;
}

export let activeBuffer: BufferHandle | null = null;

export function bindActiveGroup(
  mine: NonNullable<typeof activeSave>,
  undoRedo: NonNullable<typeof activeUndo>,
  findImpl: NonNullable<typeof activeFind>,
  handle: BufferHandle,
): void {
  activeSave = mine;
  activeUndo = undoRedo;
  activeFind = findImpl;
  activeBuffer = handle;
}

export function releaseActiveGroup(mine: NonNullable<typeof activeSave>): void {
  if (activeSave === mine) {
    activeSave = null;
    activeUndo = null;
    activeFind = null;
    activeBuffer = null;
  }
}
