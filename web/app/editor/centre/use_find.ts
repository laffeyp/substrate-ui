// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The centre's find and replace.

import * as React from "react";
import { getSearchQuery, replaceAll, replaceNext, setSearchQuery } from "@codemirror/search";
import {
  caseReplacement,
  findMatches,
  queryOf,
  scopeField,
  setFindScope,
  type FindChange,
  type FindSpec,
} from "../../../editor/codemirror/find";
import { emit as emitSignal } from "../../../instrumentation/signal_emitter";
import { EditorReplacedScope, Signal } from "../../../vocabulary/signals.gen";
import type { CentreContext } from "./context";

export function useFind(ctx: CentreContext) {
  const { paneId, editor, view } = ctx;
  // FIND / REPLACE. A new query selects the first match at or after the caret, as editors find
  // while typing. The record gets one EDITOR_FIND_QUERIED per find: when the person acts on it (↵,
  // ⇧↵, a replace, Aa or .* switched) or when typing pauses, whichever comes first; the replacement
  // is not a find.
  const findTimer = React.useRef<number | null>(null);
  const pendingFind = React.useRef<FindSpec | null>(null);
  const flushFind = () => {
    if (findTimer.current !== null) {
      window.clearTimeout(findTimer.current);
      findTimer.current = null;
    }
    const spec = pendingFind.current;
    pendingFind.current = null;
    if (!spec || !spec.search || !view.current) return;
    emitSignal(
      Signal.EDITOR_FIND_QUERIED,
      {
        regex: spec.regexp,
        case_sensitive: spec.caseSensitive,
        whole_word: spec.wholeWord,
        in_selection: spec.inSelection,
        match_count: findMatches(view.current.state).length,
      },
      { pane_id: paneId },
    );
  };
  const findImpl = {
    set(spec: FindSpec, how: FindChange) {
      const v = view.current;
      if (!v) return;
      if (how === "toggle") flushFind();
      // sel switched on takes the selection as the scope (the caret's line when it is empty); off
      // drops it.
      const has = !!v.state.field(scopeField, false);
      if (spec.inSelection && !has) {
        const sel = v.state.selection.main,
          line = v.state.doc.lineAt(sel.head);
        v.dispatch({
          effects: setFindScope.of(
            sel.empty ? { from: line.from, to: line.to } : { from: sel.from, to: sel.to },
          ),
        });
      } else if (!spec.inSelection && has) v.dispatch({ effects: setFindScope.of(null) });
      v.dispatch({ effects: setSearchQuery.of(queryOf(spec)) });
      if (how === "replace") return;
      const ms = findMatches(v.state),
        at = v.state.selection.main.from;
      const first = ms.find((m) => m.from >= at) ?? ms[0];
      if (first)
        v.dispatch({ selection: { anchor: first.from, head: first.to }, scrollIntoView: true });
      pendingFind.current = spec;
      if (findTimer.current !== null) window.clearTimeout(findTimer.current);
      findTimer.current = window.setTimeout(flushFind, 300);
    },
    step(back: boolean) {
      flushFind();
      const v = view.current;
      if (!v) return;
      const ms = findMatches(v.state);
      if (!ms.length) return;
      const sel = v.state.selection.main;
      const next = back
        ? ([...ms].reverse().find((m) => m.to <= sel.from) ?? ms[ms.length - 1])
        : (ms.find((m) => m.from >= sel.to) ?? ms[0]);
      v.dispatch({ selection: { anchor: next.from, head: next.to }, scrollIntoView: true });
    },
    replace(all: boolean) {
      flushFind();
      const v = view.current;
      if (!v) return;
      const before = findMatches(v.state).length,
        doc = v.state.doc;
      const sel = v.state.selection.main;
      const onMatch = findMatches(v.state).some((m) => m.from === sel.from && m.to === sel.to);
      // replaceNext replaces the selected match, or selects the next one first.
      if (!all && !onMatch) {
        this.step(false);
        return;
      }
      // Preserve case: the centre writes each replacement in its match's case.
      const spec = editor.getSnapshot().find;
      if (spec.preserveCase) {
        const q = getSearchQuery(v.state),
          found: { from: number; to: number; match?: RegExpExecArray }[] = [];
        const cursor = q.getCursor(v.state);
        for (let r = cursor.next(); !r.done; r = cursor.next())
          if (r.value.to > r.value.from)
            found.push(r.value as { from: number; to: number; match?: RegExpExecArray });
        const pick = all ? found : found.filter((m) => m.from === sel.from && m.to === sel.to);
        if (!pick.length) return;
        v.dispatch({
          changes: pick.map((m) => ({
            from: m.from,
            to: m.to,
            insert: caseReplacement(spec, v.state.sliceDoc(m.from, m.to), m.match),
          })),
          userEvent: all ? "input.replace.all" : "input.replace",
        });
        if (!all) this.step(false);
        emitSignal(
          Signal.EDITOR_REPLACED,
          {
            scope: all ? EditorReplacedScope.ALL : EditorReplacedScope.ONE,
            count: pick.length,
            preserve_case: true,
          },
          { pane_id: paneId },
        );
        return;
      }
      if (all ? replaceAll(v) : replaceNext(v)) {
        const count = all ? before : 1;
        if (v.state.doc !== doc)
          emitSignal(
            Signal.EDITOR_REPLACED,
            {
              scope: all ? EditorReplacedScope.ALL : EditorReplacedScope.ONE,
              count,
              preserve_case: false,
            },
            { pane_id: paneId },
          );
      }
    },
    focusCode() {
      view.current?.focus();
    },
  };
  return findImpl;
}
