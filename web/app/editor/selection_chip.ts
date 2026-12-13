// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The code's selection as a chip in the pane's input bar.

import type { Chip } from "../../surface/input/input_draft";
import { addFrom, fileChip } from "../../surface/input/attachment_chips";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import { EditorChipAddedHow, EditorKeyRefusedReason, Signal } from "../../vocabulary/signals.gen";
import { activeBuffer } from "./active_group";

/** The code's selection as a chip in the pane's input bar. Whole lines make "cart.ts 85–89" (one
 *  line "cart.ts 85"); a range inside lines "cart.ts 85:4–20" or "cart.ts 85:4–89:12" (columns from
 *  1, both ends included); no selection adds the file, as Claude Code's ⌥K adds "the current file
 *  and selection". A selection ending at the start of a line covers the lines above it. The chip
 *  carries the text the buffer shows, not the file on disk. Null with no file shown. */
export function selectionChip(): Chip | null {
  const rel = activeBuffer?.path() ?? null,
    state = activeBuffer?.state() ?? null;
  if (!rel || !state) return null;
  const name = rel.slice(rel.lastIndexOf("/") + 1);
  const sel = state.selection.main,
    doc = state.doc;
  if (sel.empty) return fileChip(rel);
  const a = doc.lineAt(sel.from);
  let b = doc.lineAt(sel.to),
    to = sel.to;
  if (to === b.from && b.number > a.number) {
    b = doc.line(b.number - 1);
    to = b.to;
  }
  if (sel.from === a.from && to === b.to) {
    return {
      kind: "lines",
      label: a.number === b.number ? `${name} ${a.number}` : `${name} ${a.number}–${b.number}`,
      ref: rel,
      span: [a.number, b.number],
      text: doc.sliceString(a.from, Math.min(doc.length, b.to + 1)),
    };
  }
  const c1 = sel.from - a.from + 1,
    c2 = to - b.from;
  return {
    kind: "lines",
    label:
      a.number === b.number
        ? `${name} ${a.number}:${c1}–${c2}`
        : `${name} ${a.number}:${c1}–${b.number}:${c2}`,
    ref: rel,
    span: [a.number, c1, b.number, c2],
    text: doc.sliceString(sel.from, to),
  };
}

/** ⌥A (how key) or right-click › Add to message in the code (how menu): the selection's chip added.
 */
export function addSelection(
  paneId: number,
  how: EditorChipAddedHow = EditorChipAddedHow.KEY,
): void {
  const chip = selectionChip();
  if (!chip) {
    emitSignal(
      Signal.EDITOR_KEY_REFUSED,
      { key: "Alt+A", reason: EditorKeyRefusedReason.NO_FILE },
      { pane_id: paneId },
    );
    return;
  }
  addFrom(paneId, chip, how);
}
