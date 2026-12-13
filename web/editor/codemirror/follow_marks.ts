// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The marks of the session's edit in flight: the lines it will replace, edged in the accent.

import { RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";

/** Following the session: the lines an edit in flight will replace, edged in the accent; a
 *  write_file call marks the whole file. Set from the editor store's marks for the file shown. */
export const setFollowMarks = StateEffect.define<{ from: number; to: number }[]>();
const FOLLOW_LINE = Decoration.line({
  class: "cm-follow",
  attributes: { "data-follow-line": "1" },
});
export const followField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(v, tr) {
    for (const e of tr.effects)
      if (e.is(setFollowMarks)) {
        const b = new RangeSetBuilder<Decoration>();
        for (const r of e.value)
          for (
            let n = tr.state.doc.lineAt(r.from).number;
            n <= tr.state.doc.lineAt(r.to).number;
            n++
          )
            b.add(tr.state.doc.line(n).from, tr.state.doc.line(n).from, FOLLOW_LINE);
        return b.finish();
      }
    return v.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});
/** The ranges a file's marks cover in a buffer: edit_file's search text where it stands, write_file
 * all. */
export function followRanges(
  doc: { toString(): string; length: number },
  marks: readonly { search: string | null }[],
): { from: number; to: number }[] {
  const text = doc.toString(),
    out: { from: number; to: number }[] = [];
  for (const m of marks) {
    if (m.search === null) {
      out.push({ from: 0, to: doc.length });
      continue;
    }
    const at = m.search ? text.indexOf(m.search) : -1;
    if (at >= 0) out.push({ from: at, to: at + m.search.length });
  }
  return out;
}
/** The first line two texts differ at, 1-based; null when they are the same. */
export function firstChange(a: string, b: string): number | null {
  if (a === b) return null;
  const x = a.split("\n"),
    y = b.split("\n");
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  return i + 1;
}
