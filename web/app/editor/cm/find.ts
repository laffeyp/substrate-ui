// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Find and replace in a buffer: the query, its matches and scope, and the counts the inspector
// draws.

import { EditorState, RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { SearchQuery, getSearchQuery, setSearchQuery } from "@codemirror/search";
import { preserveCase } from "../../derive/preserve_case";

/** FIND / REPLACE: the query is @codemirror/search's, in each buffer's state; its panel is not used
 *  (the inspector draws the fields). Every match is marked, the one the selection is on more
 *  strongly; at most FIND_CAP are marked and counted. */
const FIND_CAP = 5000;
export function findMatches(state: EditorState): { from: number; to: number }[] {
  const query = getSearchQuery(state);
  if (!query.valid) return [];
  const out: { from: number; to: number }[] = [];
  const cursor = query.getCursor(state);
  for (let r = cursor.next(); !r.done && out.length < FIND_CAP; r = cursor.next())
    if (r.value.to > r.value.from) out.push({ from: r.value.from, to: r.value.to });
  return out;
}
const MATCH = Decoration.mark({ class: "cm-find-match", attributes: { "data-find-match": "1" } });
const CURRENT = Decoration.mark({
  class: "cm-find-match cm-find-current",
  attributes: { "data-find-match": "1", "data-find-current": "1" },
});
export const findMarks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view.state);
    }
    update(up: ViewUpdate) {
      if (
        up.docChanged ||
        up.selectionSet ||
        up.transactions.some((tr) => tr.effects.some((e) => e.is(setSearchQuery)))
      )
        this.decorations = this.build(up.state);
    }
    build(state: EditorState): DecorationSet {
      const b = new RangeSetBuilder<Decoration>();
      const sel = state.selection.main;
      for (const m of findMatches(state))
        b.add(m.from, m.to, m.from === sel.from && m.to === sel.to ? CURRENT : MATCH);
      return b.finish();
    }
  },
  { decorations: (v) => v.decorations },
);
/** The counts the section draws, for a state. */
export function findCount(state: EditorState): { total: number; current: number } {
  const ms = findMatches(state),
    sel = state.selection.main;
  return {
    total: ms.length,
    current: ms.findIndex((m) => m.from === sel.from && m.to === sel.to) + 1,
  };
}
export interface FindSpec {
  search: string;
  caseSensitive: boolean;
  regexp: boolean;
  replace: string;
  wholeWord: boolean;
  preserveCase: boolean;
  inSelection: boolean;
}

/** The range the find is held to (as VS Code's Find in Selection does), taken from the selection
 *  when `sel` is switched on (the caret's line when nothing is selected), moved with each edit, and
 *  drawn faintly. The query's `test` reads it, so CodeMirror's counts, steps and replaces all keep
 *  to it. */
export const setFindScope = StateEffect.define<{ from: number; to: number } | null>();
const SCOPE = Decoration.mark({ class: "cm-find-scope", attributes: { "data-find-scope": "1" } });
export const scopeField = StateField.define<{ from: number; to: number } | null>({
  create: () => null,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setFindScope)) return e.value;
    return v && tr.docChanged
      ? { from: tr.changes.mapPos(v.from, 1), to: tr.changes.mapPos(v.to, -1) }
      : v;
  },
  provide: (f) =>
    EditorView.decorations.from(f, (sc) =>
      sc && sc.to > sc.from ? Decoration.set([SCOPE.range(sc.from, sc.to)]) : Decoration.none,
    ),
});
/** The find spec as CodeMirror's query: whole word, and the scope as its test. */
export function queryOf(spec: FindSpec): SearchQuery {
  return new SearchQuery({
    search: spec.search,
    caseSensitive: spec.caseSensitive,
    regexp: spec.regexp,
    wholeWord: spec.wholeWord,
    replace: spec.replace,
    test: (_m, st, from, to) => {
      const sc = st.field(scopeField, false);
      return !sc || (from >= sc.from && to <= sc.to);
    },
  });
}
/** A match's replacement as CodeMirror writes it (`\n`, `\t`, `\\` read; with .*, `$&`, `$1`,
 *  `$$`), then in the match's case (VS Code's preserve-case rule, derive/preserve_case.ts). */
export function caseReplacement(
  spec: FindSpec,
  matched: string,
  match: RegExpExecArray | undefined,
): string {
  let text = spec.replace.replace(/\\([nrt\\])/g, (_a, c: string) =>
    c === "n" ? "\n" : c === "r" ? "\r" : c === "t" ? "\t" : "\\",
  );
  if (spec.regexp && match)
    text = text.replace(/\$([$&]|\d+)/g, (all, i: string) =>
      i === "$" ? "$" : i === "&" ? match[0] : (match[Number(i)] ?? all),
    );
  return preserveCase(matched, text);
}
/** How the spec changed: the query typed, Aa or .* switched, or the replacement typed (not a new
 * find). */
export type FindChange = "typed" | "toggle" | "replace";
