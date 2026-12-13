// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The marks of the lines changed against the base: added lines lit, removed lines drawn above where
// they stood.

import {
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  GutterMarker,
  WidgetType,
  gutter,
  type DecorationSet,
} from "@codemirror/view";
import { ADDED } from "./code_look";

export interface Hunk {
  old_start: number;
  old_count: number;
  new_start: number;
  new_count: number;
  lines: string[];
}

class Mark extends GutterMarker {
  constructor(
    readonly sign: string,
    readonly colour: string,
  ) {
    super();
  }
  override toDOM() {
    const s = document.createElement("span");
    s.textContent = this.sign;
    s.style.color = this.colour;
    return s;
  }
}
class Removed extends WidgetType {
  constructor(readonly lines: string[]) {
    super();
  }
  override toDOM() {
    const box = document.createElement("div");
    for (const l of this.lines) {
      const d = document.createElement("div");
      d.className = "cm-removed";
      d.setAttribute("data-removed-line", "1");
      d.textContent = "−  " + l.slice(1);
      box.appendChild(d);
    }
    return box;
  }
}

/** The hunks as decorations: added lines marked and lit; removed lines as a block before where they
 * stood. */
function marks(state: EditorState, hunks: readonly Hunk[]): DecorationSet {
  const found: { from: number; deco: Decoration }[] = [];
  for (const hunk of hunks) {
    const removed = hunk.lines.filter((l) => l.startsWith("-"));
    if (removed.length) {
      // git's new_start: the first new line, or for a pure removal the line it follows (0: the
      // top).
      const at =
        hunk.new_count > 0
          ? state.doc.line(Math.min(hunk.new_start, state.doc.lines)).from
          : hunk.new_start >= state.doc.lines
            ? state.doc.length
            : state.doc.line(hunk.new_start + 1).from;
      found.push({
        from: at,
        deco: Decoration.widget({ widget: new Removed(removed), block: true, side: -1 }),
      });
    }
    for (let n = hunk.new_start; n < hunk.new_start + hunk.new_count && n <= state.doc.lines; n++)
      found.push({
        from: state.doc.line(n).from,
        deco: Decoration.line({ class: "cm-added", attributes: { "data-added-line": "1" } }),
      });
  }
  found.sort((x, y) => x.from - y.from);
  const b = new RangeSetBuilder<Decoration>();
  for (const m of found) b.add(m.from, m.from, m.deco);
  return b.finish();
}
/** The buffer's hunks against the base, set again after a run of edits. */
export const setHunks = StateEffect.define<readonly Hunk[]>();

/** The marks of the file as read; between recounts they move with the buffer's edits; the + gutter
 *  reads them, not the line numbers they began at. */
export function hunkExtension(hunks: Hunk[]): Extension {
  const field = StateField.define<DecorationSet>({
    create: (state) => marks(state, hunks),
    update(v, tr) {
      for (const e of tr.effects) if (e.is(setHunks)) return marks(tr.state, e.value);
      return v.map(tr.changes);
    },
    provide: (f) => EditorView.decorations.from(f),
  });
  const plus = new Mark("+", ADDED);
  const lit = (view: EditorView, from: number) => {
    let hit = false;
    view.state.field(field).between(from, from, (_a, _b, deco) => {
      if (deco.spec.class === "cm-added") {
        hit = true;
        return false;
      }
      return undefined;
    });
    return hit;
  };
  return [
    field,
    gutter({
      class: "cm-change-gutter",
      lineMarker: (view, line) => (lit(view, line.from) ? plus : null),
    }),
  ];
}
