// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The trace's record of the editor view: when a pane's editor opens and closes, and what it draws.
// What it draws is also kept in the pane's editor state as the anchors the editor paints in its
// corner, so that a screenshot can be read against the trace.

import type { EditorDrawnFields } from "../editor/editor_drawn";
import { groupLayout } from "../editor/editor_groups";
import { editorFor, type EditorState } from "../editor/editor_pane_state";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { settings } from "../surface/viewer_settings";
import {
  EditorDrawnBinding,
  EditorDrawnDock,
  EditorDrawnLeftTab,
  EditorDrawnMode,
  EditorDrawnShowing,
  EditorOpenedBinding,
  Signal,
  type SignalPayloads,
} from "../vocabulary/signals.gen";
import { paneOf, type AppState } from "./app_state";
import { editorBase } from "./open_view";

type EditorDrawn = SignalPayloads[Signal.EDITOR_DRAWN];

const FOLLOW_MARKS_PAINTED = 15;

function drawnMode(mode: string | null): EditorDrawnMode {
  if (!mode) return EditorDrawnMode.NONE;
  if (mode.startsWith("visual")) return EditorDrawnMode.VISUAL;
  if (mode === "insert") return EditorDrawnMode.INSERT;
  return mode === "replace" ? EditorDrawnMode.REPLACE : EditorDrawnMode.NORMAL;
}

function editorDrawn(shown: EditorState, paneId: number): EditorDrawn {
  return {
    tab_count: shown.tabs.length,
    left_folded: shown.folded.left,
    right_folded: shown.folded.right,
    bottom_folded: shown.folded.bottom,
    showing: shown.showing === "meta" ? EditorDrawnShowing.LENSES : EditorDrawnShowing.SPINE,
    left_tab: shown.leftTab as EditorDrawnLeftTab,
    binding: settings.getSnapshot().binding as EditorDrawnBinding,
    mode: drawnMode(shown.mode),
    unsaved: shown.unsaved.length,
    conflict: !!shown.conflict && shown.conflict === shown.active,
    follow_marks: shown.follow.length,
    dock: shown.dock === "right" ? EditorDrawnDock.RIGHT : EditorDrawnDock.BOTTOM,
    sides_swapped: shown.swapped,
    focus: shown.focus.on,
    tree_rows: shown.treeRows,
    modified_dots: shown.modifiedDots,
    outline_rows: shown.inspector.outlineRows,
    hunks: shown.inspector.hunks,
    activity_rows: shown.inspector.activityRows,
    history_rows: shown.inspector.historyRows,
    groups: groupLayout(paneId).getSnapshot().cells.length,
  };
}

function anchorsOf(
  seq: number,
  drawn: EditorDrawn,
): Pick<EditorDrawnFields, "anchor" | "anchor2" | "anchor3"> {
  return {
    anchor: {
      seq,
      tree_rows: drawn.tree_rows,
      modified_dots: drawn.modified_dots,
      left_folded: drawn.left_folded,
      right_folded: drawn.right_folded,
      bottom_folded: drawn.bottom_folded,
      dock_right: drawn.dock === EditorDrawnDock.RIGHT,
      sides_swapped: drawn.sides_swapped,
      focus: drawn.focus,
    },
    anchor3: {
      seq,
      mode: drawn.mode,
      binding: drawn.binding,
      unsaved: drawn.unsaved,
      conflict: drawn.conflict,
      meta: drawn.showing === EditorDrawnShowing.LENSES,
      follow_marks: Math.min(FOLLOW_MARKS_PAINTED, drawn.follow_marks),
      left_tab: drawn.left_tab,
    },
    anchor2: {
      seq,
      tab_count: drawn.tab_count,
      outline_rows: drawn.outline_rows,
      hunks: drawn.hunks,
      activity_rows: drawn.activity_rows,
      history_rows: drawn.history_rows,
    },
  };
}

export class EditorSignals {
  private lastDrawn: string | null = null;

  noteChange(before: AppState, now: AppState): void {
    const wasOpen = editorBase(before.vs);
    const isOpen = editorBase(now.vs);
    const stays = wasOpen && isOpen && before.focused === now.focused;
    if (stays) return;
    if (wasOpen && paneOf(now, before.focused)) this.noteClosed(before.focused);
    if (isOpen) this.noteOpened(now.focused);
  }

  noteDrawn(paneId: number): void {
    const editor = editorFor(paneId);
    const drawn = editorDrawn(editor.getSnapshot(), paneId);
    const key = JSON.stringify(drawn);
    if (key === this.lastDrawn) return;
    this.lastDrawn = key;
    const written = emitSignal(Signal.EDITOR_DRAWN, drawn, { pane_id: paneId });
    editor.set(anchorsOf(written.proc_seq, drawn));
  }

  private noteClosed(paneId: number): void {
    emitSignal(
      Signal.EDITOR_CLOSED,
      { tab_count: editorFor(paneId).getSnapshot().tabs.length },
      { pane_id: paneId },
    );
  }

  private noteOpened(paneId: number): void {
    emitSignal(
      Signal.EDITOR_OPENED,
      { binding: settings.getSnapshot().binding as EditorOpenedBinding },
      { pane_id: paneId },
    );
    this.lastDrawn = null;
  }
}
