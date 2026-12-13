// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The buffer's extensions and its update listener: the link click, the settings' compartments, the
// unsaved mark, the find's count, the marks' recount and the outline.

import type * as React from "react";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { setSearchQuery } from "@codemirror/search";
import { linkAt } from "../../../editor/markdown_links";
import { lineHunks } from "../../../views/line_diff";
import { lookTheme, CONF } from "../../../editor/codemirror/code_look";
import { findCount } from "../../../editor/codemirror/find";
import { outlineOf } from "../../../editor/codemirror/outline";
import { setHunks } from "../../../editor/codemirror/change_marks";
import { bindingExtension } from "../../../editor/codemirror/key_bindings";
import { HOOKS } from "../active_group";
import { followLink } from "../links";
import { MARKDOWN } from "../tabs";
import { BASES, DISK, noteBufferEdit } from "../buffers";
import { EditorLinkFollowedView } from "../../../vocabulary/signals.gen";
import type { CentreContext } from "./context";

export function centreExtensions(
  ctx: CentreContext,
  recount: React.MutableRefObject<boolean>,
  outlineTimer: React.MutableRefObject<number | null>,
) {
  const { paneId, sessionId, editor, view, shown, key, markUnsaved, against, now } = ctx;
  const configured = (): Extension[] => [
    // ⌘-click on a link follows it (as VS Code's editor does); on anything else, ⌘-click is the
    // editor's own (another caret).
    EditorView.domEventHandlers({
      mousedown: (e, v) => {
        if (!e.metaKey || e.button !== 0 || !shown.current) return false;
        const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
        if (pos === null) return false;
        const line = v.state.doc.lineAt(pos);
        const target = linkAt(line.text, pos - line.from, MARKDOWN.test(shown.current));
        if (!target) return false;
        e.preventDefault();
        void followLink(target, {
          paneId,
          sessionId,
          file: shown.current,
          text: v.state.doc.toString(),
          view: EditorLinkFollowedView.SOURCE,
        });
        return true;
      },
    }),
    CONF.binding.of(bindingExtension(now.current.binding, HOOKS)),
    CONF.look.of(lookTheme(now.current.look, now.current.scheme)),
    CONF.matches.of([]),
  ];
  const listener = EditorView.updateListener.of((up) => {
    // The caret's line, for OUTLINE's current symbol.
    if (up.selectionSet) {
      const head = up.state.selection.main.head,
        line = up.state.doc.lineAt(head);
      editor.set({ caretLine: line.number, caretCol: head - line.from + 1 });
    }
    // The find's counts follow the buffer, the selection and the query.
    if (
      up.docChanged ||
      up.selectionSet ||
      up.transactions.some((tr) => tr.effects.some((e) => e.is(setSearchQuery)))
    ) {
      const fc = findCount(up.state),
        was = editor.getSnapshot().findCount;
      if (fc.total !== was.total || fc.current !== was.current) editor.set({ findCount: fc });
    }
    // nano's key list closes on the next action.
    if (
      up.transactions.length &&
      editor.getSnapshot().nanoHelp &&
      !up.transactions.some((tr) => tr.isUserEvent("help.nano"))
    )
      editor.set({ nanoHelp: false });
    if (!up.docChanged || !shown.current) return;
    const rel = shown.current,
      base = DISK.get(key(rel)) ?? "";
    markUnsaved(rel, up.state.doc.length !== base.length || up.state.doc.toString() !== base);
    noteBufferEdit();
    // The marks and the status line's count follow the buffer against the base before the next
    // paint: once the update is done (a dispatch inside an update is refused), in one microtask per
    // run of changes. The diff skips the shared head and tail, so it costs a pass over the text.
    if (!recount.current) {
      recount.current = true;
      queueMicrotask(() => {
        recount.current = false;
        const v = view.current;
        if (!v || shown.current !== rel) return;
        const text = v.state.doc.toString(),
          b = BASES.get(key(rel));
        const bh = b ? lineHunks(b.text, text) : null;
        if (bh) v.dispatch({ effects: setHunks.of(bh) });
        // The inspector's CHANGES follows the buffer while it has unsaved edits.
        editor.set({
          vsBase: against(rel, text),
          bufferHunks: bh && text !== (DISK.get(key(rel)) ?? "") ? bh : null,
        });
      });
    }
    // The outline needs the syntax tree: it follows once typing pauses.
    if (outlineTimer.current !== null) window.clearTimeout(outlineTimer.current);
    outlineTimer.current = window.setTimeout(() => {
      outlineTimer.current = null;
      if (view.current && shown.current === rel)
        editor.set({ outline: outlineOf(view.current.state) });
    }, 150);
  });
  return { configured, listener };
}
