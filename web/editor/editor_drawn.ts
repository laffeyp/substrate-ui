// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the editor view's areas report for App's EDITOR_DRAWN (sprint 410): the files tree writes
// how many rows it draws; App reads it after each commit.

import type { Anchor, Anchor2, Anchor3 } from "./instrumentation/pixel_anchor";

export interface EditorDrawnFields {
  /** Rows the files tree draws: the entries of the top folder and of every open folder. */
  treeRows: number;
  /** Files the tree draws with the changed-vs-main dot (sprint 413). */
  modifiedDots: number;
  anchor3: Anchor3 | null;
  /** What the inspector draws (sprint 422): its outline, hunk, activity and history rows. */
  inspector: { outlineRows: number; hunks: number; activityRows: number; historyRows: number };
  /** The anchor's second row as last painted; null before one. */
  anchor2: Anchor2 | null;
  /** The last EDITOR_DRAWN record, as the view's pixel anchor paints it (sprint 411); null before
   * one. */
  anchor: Anchor | null;
}

export const initialEditorDrawn = (): EditorDrawnFields => ({
  treeRows: 0,
  modifiedDots: 0,
  anchor3: null,
  inspector: { outlineRows: 0, hunks: 0, activityRows: 0, historyRows: 0 },
  anchor2: null,
  anchor: null,
});
