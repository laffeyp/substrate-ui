// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What each command of the menu does in this window. Close, save, undo and redo act on the editor
// while it is the open view, and on the page otherwise.

import { toggleDock, toggleFocus, toggleSwap } from "../editor/editor_layout";
import { editorFor } from "../editor/editor_pane_state";
import { requestSave, routeUndo } from "../editor/focused_group";
import { openQuick } from "../editor/QuickOpen";
import { closeFile, closeFocusedGroup } from "../editor/tabs";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import type { ShellCommand } from "../surface/menu_commands";
import {
  EditorGroupClosedHow,
  EditorKeyRefusedReason,
  RecordOpenedHow,
  Signal,
  UndoRoutedDirection,
  UndoRoutedTo,
  ViewChangedCause,
} from "../vocabulary/signals.gen";
import { showsPicker, type AppHost } from "./app_state";
import { openSettings } from "./dialog_state";
import { Surface } from "./open_view";
import type { PaneGrid } from "./pane_grid";
import { controllerOf } from "./pane_registry";
import type { PanePicker } from "./run_initials/pane_picker";
import type { ViewChanges } from "./view_changes";

export interface CommandParts {
  viewChanges: ViewChanges;
  paneGrid: PaneGrid;
  panePicker: PanePicker;
}

function refuseKey(key: string, reason: EditorKeyRefusedReason, paneId: number): void {
  emitSignal(Signal.EDITOR_KEY_REFUSED, { key, reason }, { pane_id: paneId });
}

function undoOnPage(direction: "undo" | "redo"): UndoRoutedTo {
  return document.execCommand(direction) ? UndoRoutedTo.PAGE : UndoRoutedTo.NONE;
}

function closeInEditor(paneId: number): void {
  const { active } = editorFor(paneId).getSnapshot();
  if (active) closeFile(active, paneId);
  else if (!closeFocusedGroup(paneId, EditorGroupClosedHow.KEY))
    refuseKey("Meta+w", EditorKeyRefusedReason.NO_FILE, paneId);
}

function chooseRecord(): void {
  const native = (
    window as unknown as { native?: { openRecordDialog?: () => Promise<string | null> } }
  ).native;
  native
    ?.openRecordDialog?.()
    .then((path) => {
      if (!path) return;
      controllerOf(1)
        ?.attach.attachRecordRoot(path, RecordOpenedHow.OPEN_RECORD)
        .catch(() => undefined);
    })
    .catch(() => undefined);
}

export class WindowCommands {
  private readonly host: AppHost;
  private readonly parts: CommandParts;
  private readonly actions: Record<ShellCommand, () => void> = {
    "toggle-meta": () => this.parts.viewChanges.toggleMeta(ViewChangedCause.MENU),
    "toggle-assays": () => this.parts.viewChanges.togglePage(Surface.Assay, ViewChangedCause.MENU),
    "toggle-editor": () =>
      this.parts.viewChanges.toggleEditor(ViewChangedCause.MENU, "View > Editor"),
    "leave-editor": () =>
      this.inEditor(() => this.parts.viewChanges.show("panes", ViewChangedCause.KEY)),
    "editor-dock": () => this.inEditor(toggleDock),
    "editor-swap": () => this.inEditor(toggleSwap),
    "editor-focus": () => this.inEditor(toggleFocus),
    "quick-open": () => this.inEditor(openQuick),
    settings: openSettings,
    "close-pane": () => this.inEditor(closeInEditor, (paneId) => this.parts.paneGrid.close(paneId)),
    save: () =>
      this.inEditor(requestSave, (paneId) =>
        refuseKey("Meta+s", EditorKeyRefusedReason.NOT_EDITOR, paneId),
      ),
    undo: () => this.stepHistory("undo", UndoRoutedDirection.UNDO),
    redo: () => this.stepHistory("redo", UndoRoutedDirection.REDO),
    open: () => this.open(),
  };

  constructor(host: AppHost, parts: CommandParts) {
    this.host = host;
    this.parts = parts;
  }

  run(command: ShellCommand): void {
    this.actions[command]();
  }

  private inEditor(action: (paneId: number) => void, otherwise?: (paneId: number) => void): void {
    const { vs, focused } = this.host.state;
    if (vs.view === "editor") action(focused);
    else otherwise?.(focused);
  }

  private stepHistory(command: "undo" | "redo", direction: UndoRoutedDirection): void {
    const { vs, focused } = this.host.state;
    const target = vs.view === "editor" ? routeUndo(command) : undoOnPage(command);
    emitSignal(Signal.UNDO_ROUTED, { direction, to: target }, { pane_id: focused });
  }

  private open(): void {
    const { state } = this.host;
    if (showsPicker(state, state.focused) && state.vs.view === "panes")
      void this.parts.panePicker.chooseFolder(state.focused);
    else chooseRecord();
  }
}
