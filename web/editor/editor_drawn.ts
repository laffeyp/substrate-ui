// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the editor view's areas report for App's EDITOR_DRAWN (sprint 410): the files tree writes
// how many rows it draws; App reads it after each commit.

import type { Anchor, Anchor2, Anchor3 } from "./instrumentation/pixel_anchor";

export interface EditorDrawnFields {
  treeRows: number;
  modifiedDots: number;
  anchor3: Anchor3 | null;
  inspector: { outlineRows: number; hunks: number; activityRows: number; historyRows: number };
  anchor2: Anchor2 | null;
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
