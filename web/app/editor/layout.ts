// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's layout actions: fold, dock, swap, the meta pane, and focus.

import { GraphMode } from "../../views/meta_state";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import {
  EditorColumnFoldedCause,
  EditorColumnFoldedColumn,
  EditorDockSetDock,
  EditorInspectorSwappedShowing,
  Signal,
} from "../../vocabulary/signals.gen";
import { stopFollowing } from "../../views/scroll_follow";
import { selectSeqFromEditor, setMode } from "../../views/meta_state";
import { editorFor } from "../state/editor";

export type Column = "left" | "right" | "bottom";

/** Fold a column to its rail, or the terminal to its sill, or unfold it: the store changes and one
 *  EDITOR_COLUMN_FOLDED says which, which way and why. */
export function foldColumn(
  column: Column,
  folded: boolean,
  cause: EditorColumnFoldedCause,
  paneId: number,
): void {
  const editor = editorFor(paneId);
  const st = editor.getSnapshot();
  if (st.folded[column] === folded) return;
  // A person's own fold or unfold while focus is on ends focus; the layout stays as they left it.
  if (st.focus.on && cause !== EditorColumnFoldedCause.FOCUS) {
    editor.set({ focus: { on: false, before: null } });
    emitSignal(Signal.EDITOR_FOCUS_SET, { on: false }, { pane_id: paneId });
  }
  editor.set({ folded: { ...editor.getSnapshot().folded, [column]: folded } });
  emitSignal(
    Signal.EDITOR_COLUMN_FOLDED,
    { column: column as EditorColumnFoldedColumn, folded, cause },
    { pane_id: paneId },
  );
}

/** View ▸ Dock Terminal Right: below the centre, or a column right of it. */
export function toggleDock(paneId: number): void {
  const editor = editorFor(paneId);
  const dock = editor.getSnapshot().dock === "bottom" ? "right" : "bottom";
  editor.set({ dock });
  emitSignal(Signal.EDITOR_DOCK_SET, { dock: dock as EditorDockSetDock }, { pane_id: paneId });
}

/** View ▸ Swap Sides: the files column and the inspector change sides. */
export function toggleSwap(paneId: number): void {
  const editor = editorFor(paneId);
  const swapped = !editor.getSnapshot().swapped;
  editor.set({ swapped });
  emitSignal(Signal.EDITOR_SIDES_SWAPPED, { swapped }, { pane_id: paneId });
}

/** ⌘M and View ▸ Meta in the editor: the meta pane opens inside the editor view, in the right
 *  column where the inspector is, and closes again; the column unfolds if it was folded. */
export function toggleMetaPane(paneId: number, to?: "inspector" | "meta"): void {
  const editor = editorFor(paneId);
  const st = editor.getSnapshot();
  const showing = to ?? (st.showing === "inspector" ? "meta" : "inspector");
  if (st.folded.right) foldColumn("right", false, EditorColumnFoldedCause.KEY, paneId);
  if (showing === st.showing) return;
  editor.set({ showing });
  emitSignal(
    Signal.EDITOR_INSPECTOR_SWAPPED,
    {
      showing:
        showing === "meta"
          ? EditorInspectorSwappedShowing.LENSES
          : EditorInspectorSwappedShowing.SPINE,
    },
    { pane_id: paneId },
  );
}

/** ACTIVITY's ◂: the meta pane in the editor, its stream lens, the call's seq lit. */
export function openSeq(seq: number, paneId: number, sessionId: string | null): void {
  toggleMetaPane(paneId, "meta");
  setMode(GraphMode.Stream, paneId, sessionId);
  selectSeqFromEditor(seq, paneId);
  // The lit row and its inspector into view, once the lens has drawn them.
  const reveal = (tries: number) =>
    requestAnimationFrame(() => {
      const row = document.querySelector(
        `[data-editor-area="right"] [data-stream-inspector="${seq}"]`,
      );
      const scroller = row?.closest<HTMLElement>("[data-stream-scroll]");
      if (row && scroller) {
        stopFollowing(scroller);
        row.scrollIntoView({ block: "center" });
      } else if (tries > 0) reveal(tries - 1);
    });
  reveal(10);
}

/** View ▸ Focus: everything folds but the prompt; again, the folds focus made are undone and the
 *  layout before it returns. */
export function toggleFocus(paneId: number): void {
  const editor = editorFor(paneId);
  const st = editor.getSnapshot();
  const cols: Column[] = ["left", "right", "bottom"];
  if (!st.focus.on) {
    editor.set({ focus: { on: true, before: st.folded } });
    emitSignal(Signal.EDITOR_FOCUS_SET, { on: true }, { pane_id: paneId });
    for (const c of cols) foldColumn(c, true, EditorColumnFoldedCause.FOCUS, paneId);
    return;
  }
  const before = st.focus.before ?? { left: false, right: false, bottom: false };
  editor.set({ focus: { on: false, before: null } });
  emitSignal(Signal.EDITOR_FOCUS_SET, { on: false }, { pane_id: paneId });
  for (const c of cols) if (!before[c]) foldColumn(c, false, EditorColumnFoldedCause.FOCUS, paneId);
}
