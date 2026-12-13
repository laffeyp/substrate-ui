// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The file the centre shows: placing it in the view, parking it for its tab, and reading it when
// the tab, the session, a write or a reload asks.

import * as React from "react";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import { search, setSearchQuery } from "@codemirror/search";
import { baseText } from "../../../editor/status_line_text";
import { lineHunks, type Hunk } from "../../../views/line_diff";
import type { EditorState as EditorStoreState } from "../../../editor/editor_pane_state";
import { findCount, findMarks, queryOf, scopeField } from "../../../editor/codemirror/find";
import { firstChange, followField } from "../../../editor/codemirror/follow_marks";
import { outlineOf } from "../../../editor/codemirror/outline";
import { hunkExtension, setHunks } from "../../../editor/codemirror/change_marks";
import {
  BYTE_TEXT,
  CONF,
  READ_ONLY,
  THEME,
  languageOf,
  lookTheme,
  matchesFor,
} from "../../../editor/codemirror/code_look";
import { bindingExtension } from "../../../editor/codemirror/key_bindings";
import { HOOKS } from "../active_group";
import {
  BASES,
  BUFFERS,
  CODECS,
  DIFFS,
  DISK,
  ENDS,
  NO_DIFF,
  SHAS,
  SHOWN,
  WRITES,
  WRITE_CODEC,
  lineEnd,
  normal,
  type FileFacts,
} from "../buffers";
import { daemonFetch } from "../../../transport/daemon_requests";
import { emit as emitSignal } from "../../../instrumentation/signal_emitter";
import { DiffReadBase, Signal } from "../../../vocabulary/signals.gen";
import type { CentreContext } from "./context";

export function useShownFile(
  ctx: CentreContext,
  st: EditorStoreState,
  writes: number,
  reloads: number,
  listener: Extension,
  configured: () => Extension[],
) {
  const {
    paneId,
    sessionId,
    editor,
    view,
    shown,
    host,
    key,
    unsaved,
    markUnsaved,
    against,
    takeJump,
    now,
  } = ctx;
  /** The followed edit whose landing the view last brought into view. */
  const shownLanded = React.useRef<number | null>(null);
  const [facts, setFacts] = React.useState<{ path: string; file: FileFacts } | null>(null);
  /** A file's state into the view, its language, binding, find and marks, and the store's caret,
   *  outline and count; the state and the facts kept for its tab. `asked`: when its read was asked,
   *  for EDITOR_FILE_SHOWN. */
  const placeView = (
    rel: string,
    placed: EditorState,
    file: FileFacts,
    opts: { kept: boolean; landedLine: number | null; asked: number },
  ) => {
    const lang = file.encoding === "binary" ? null : languageOf(rel);
    const switched = shown.current !== rel;
    shown.current = rel;
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" });
    const keptScroll = switched ? SHOWN.get(key(rel))?.scroll : undefined;
    if (!view.current) view.current = new EditorView({ state: placed, parent: root, root });
    else view.current.setState(placed);
    // A tab comes back where it was left, and a file shown for the first time starts at its top;
    // the view would otherwise keep the last file's scroll, and a short tab after a long one would
    // open far down.
    if (switched) {
      if (keptScroll) view.current.dispatch({ effects: keptScroll });
      else view.current.scrollDOM.scrollTop = 0;
    }
    // The time to show a different file, from its read asked to its text placed (taken here, at
    // placement). Written after the render's commit, not inside it: on a return to the editor with
    // a tab already read, this layout effect places the text before App's componentDidUpdate writes
    // EDITOR_OPENED, and written at once the editor record would come before the editor run it
    // belongs to (invariant S11).
    if (switched) {
      const ms = Math.round(performance.now() - opts.asked);
      queueMicrotask(() => emitSignal(Signal.EDITOR_FILE_SHOWN, { ms }, { pane_id: paneId }));
    }
    // A language not loaded yet comes when it arrives, into the buffer still shown; a kept buffer
    // takes the loaded one. A file that is not text has none.
    editor.set({ language: lang?.name ?? null });
    if (lang && lang.support)
      view.current.dispatch({ effects: CONF.language.reconfigure(lang.support) });
    else if (lang) {
      void lang
        .load()
        .then((support) => {
          const v = view.current;
          if (!v || shown.current !== rel) return;
          v.dispatch({ effects: CONF.language.reconfigure(support) });
          editor.set({ outline: outlineOf(v.state) });
        })
        .catch(() => undefined);
    }
    // A kept buffer takes the binding of now; every buffer takes the find's query.
    view.current.dispatch({
      effects: [
        CONF.binding.reconfigure(bindingExtension(now.current.binding, HOOKS)),
        CONF.look.reconfigure(lookTheme(now.current.look, now.current.scheme)),
        CONF.matches.reconfigure(matchesFor(now.current.matches, lang?.name ?? null)),
        setSearchQuery.of(queryOf(editor.getSnapshot().find)),
      ],
    });
    editor.set({ findCount: findCount(view.current.state) });
    if (opts.landedLine !== null)
      view.current.dispatch({
        effects: EditorView.scrollIntoView(
          view.current.state.doc.line(Math.min(opts.landedLine, view.current.state.doc.lines)).from,
          { y: "center" },
        ),
      });
    const head = placed.selection.main.head,
      line = placed.doc.lineAt(head);
    // A kept buffer with unsaved edits is marked, and listed, as the buffer it is.
    const placedText = placed.doc.toString(),
      placedBase = BASES.get(key(rel));
    const placedHunks =
      opts.kept && placedBase && placedText !== (DISK.get(key(rel)) ?? "")
        ? lineHunks(placedBase.text, placedText)
        : null;
    if (placedHunks) view.current.dispatch({ effects: setHunks.of(placedHunks) });
    editor.set({
      outline: outlineOf(placed),
      caretLine: line.number,
      caretCol: head - line.from + 1,
      vsBase: against(rel, placedText),
      bufferHunks: placedHunks,
    });
    takeJump();
    // Quick open's ↵ gives the code the focus once the file is placed.
    if (editor.getSnapshot().focusOnOpen === rel) {
      editor.set({ focusOnOpen: null });
      view.current.focus();
    }
    SHOWN.set(key(rel), { state: view.current.state, file });
  };
  /** The file shown now, kept for its tab: its state in SHOWN, and in BUFFERS while it has unsaved
   * edits. */
  const park = () => {
    const prev = shown.current,
      v = view.current;
    if (!prev || !v) return;
    if (unsaved(prev)) BUFFERS.set(key(prev), v.state);
    const kept = SHOWN.get(key(prev));
    if (kept) SHOWN.set(key(prev), { ...kept, state: v.state, scroll: v.scrollSnapshot() });
  };
  // A layout effect, so a kept tab's text is placed before the browser paints the click.
  React.useLayoutEffect(() => {
    const rel = st.active;
    if (!rel) {
      setFacts(null);
      return;
    }
    let live = true;
    const q = encodeURIComponent(rel),
      sid = encodeURIComponent(sessionId);
    const writesAtRead = WRITES.get(key(rel)) ?? 0;
    // A file that is not text reads as Latin-1 to edit; a text file ignores `as`. The read is the
    // same in every form, so hex, binary and octal type into the same buffer. The text is placed
    // when the file read lands, with the file's last known comparison; the comparison applies when
    // it lands (the `Promise.all` below), so a slow comparison delays only the marks, never the
    // text.
    const asked = performance.now();
    const fileRead = daemonFetch(`/api/session/${sid}/file?path=${q}&as=latin-1`).then(
      (r) => r.json() as Promise<FileFacts>,
    );
    const diffRead = daemonFetch(`/api/session/${sid}/diff?path=${q}`).then((r) =>
      r.ok ? (r.json() as Promise<{ hunks: Hunk[]; base: string }>) : NO_DIFF,
    );
    const stale = () => !live || (WRITES.get(key(rel)) ?? 0) !== writesAtRead;
    // A tab already read: its kept state is placed now, with no read first.
    const ready = shown.current !== rel ? SHOWN.get(key(rel)) : undefined;
    if (ready && host.current) {
      park();
      const kept = unsaved(rel) ? BUFFERS.get(key(rel)) : undefined;
      if (kept) BUFFERS.delete(key(rel));
      setFacts({ path: rel, file: ready.file });
      const known = DIFFS.get(key(rel)) ?? NO_DIFF;
      editor.set({
        file: {
          path: rel,
          size: ready.file.size,
          modified: ready.file.modified,
          encoding: ready.file.encoding,
          lineEndings: ready.file.line_endings,
          text: ready.file.text,
        },
        hunks: known.hunks,
      });
      placeView(rel, kept ?? ready.state, ready.file, { kept: !!kept, landedLine: null, asked });
    }
    fileRead
      .then((file) => {
        if (stale()) return;
        const diff = DIFFS.get(key(rel)) ?? NO_DIFF;
        setFacts({ path: rel, file });
        editor.set({
          file: {
            path: rel,
            size: file.size,
            modified: file.modified,
            encoding: file.encoding,
            lineEndings: file.line_endings,
            text: file.text,
          },
          hunks: diff.hunks,
        });
        if (file.text === null || !host.current) return;
        const root = host.current.shadowRoot ?? host.current.attachShadow({ mode: "open" });
        // The buffer shown is the same file with unsaved changes: it stays as typed.
        if (shown.current === rel && view.current && unsaved(rel)) return;
        // Another file: the one shown is kept for its tab (every file; its unsaved edits in
        // BUFFERS).
        if (shown.current && shown.current !== rel) park();
        // A file that is not text keeps every byte: no line end is rewritten on the way in or out.
        const bytes = file.encoding === "binary";
        const lang = bytes ? null : languageOf(rel);
        const text = bytes ? file.text : normal(file.text);
        const record = () => {
          DISK.set(key(rel), text);
          if (file.sha256) SHAS.set(key(rel), file.sha256);
          ENDS.set(key(rel), bytes ? "\n" : lineEnd(file.text!));
          CODECS.set(key(rel), WRITE_CODEC[file.encoding ?? "utf-8"] ?? "utf-8");
          // No base outside git or in a repository with no commit; the status line then shows no
          // `vs`.
          if (diff.base && diff.base !== DiffReadBase.NONE && diff.base !== DiffReadBase.NO_COMMIT)
            BASES.set(key(rel), { name: diff.base, text: baseText(text, diff.hunks) });
          else BASES.delete(key(rel));
        };
        // The file on disk is the buffer shown (the centre's own save, landing on the record): the
        // buffer, its caret and its undo history stay; the read's facts and the marks are taken.
        if (shown.current === rel && view.current && text === view.current.state.doc.toString()) {
          record();
          markUnsaved(rel, false);
          view.current.dispatch({ effects: setHunks.of(diff.hunks) });
          editor.set({ bufferHunks: null });
          editor.set({
            outline: outlineOf(view.current.state),
            vsBase: against(rel, view.current.state.doc.toString()),
          });
          return;
        }
        const kept = shown.current !== rel && unsaved(rel) ? BUFFERS.get(key(rel)) : undefined;
        let placed: EditorState;
        let landedLine: number | null = null;
        if (kept) {
          BUFFERS.delete(key(rel));
          placed = kept;
        } else {
          record();
          // A read again of the file already shown keeps the caret's line (clamped to the new
          // length): a write landing on the record does not move the reader's place. Another file
          // opens at its first line.
          const prev = shown.current === rel && view.current ? view.current.state : null;
          const keep = prev
            ? Math.min(
                prev.doc.lineAt(prev.selection.main.head).number,
                file.text.split("\n").length,
              )
            : 1;
          // A followed edit that just landed on this file brings its first changed line into view.
          const landed = editor.getSnapshot().followLanded;
          if (prev && landed && landed.path === rel && landed.seq !== shownLanded.current) {
            shownLanded.current = landed.seq;
            landedLine = firstChange(prev.doc.toString(), text);
          }
          // Every file the server reads as text edits, in any encoding; `read_only` stays honoured.
          // `readOnly` stops CodeMirror's commands, and its view ignores typed changes while it is
          // set (@codemirror/view, "Ignore changes when the editor is read-only").
          const state = EditorState.create({
            doc: file.text,
            extensions: [
              ...configured(),
              lineNumbers(),
              hunkExtension(diff.hunks),
              CONF.language.of(lang?.support ?? []),
              THEME,
              search(),
              findMarks,
              scopeField,
              followField,
              listener,
              ...(bytes ? BYTE_TEXT : []),
              ...(file.read_only ? READ_ONLY : []),
            ],
          });
          placed =
            keep > 1
              ? state.update({ selection: { anchor: state.doc.line(keep).from } }).state
              : state;
          markUnsaved(rel, false);
        }
        placeView(rel, placed, file, { kept: !!kept, landedLine, asked });
      })
      .catch(() => undefined);
    // The comparison, once both reads have landed: the base, the marks, the status line's count and
    // CHANGES. The text, the caret and the undo history are not touched.
    Promise.all([fileRead, diffRead])
      .then(([file, diff]) => {
        if (stale()) return;
        DIFFS.set(key(rel), diff);
        editor.set({ hunks: diff.hunks });
        if (file.text === null) return;
        const text = file.encoding === "binary" ? file.text : normal(file.text);
        // No base outside git or in a repository with no commit; the status line then shows no
        // `vs`.
        if (diff.base && diff.base !== DiffReadBase.NONE && diff.base !== DiffReadBase.NO_COMMIT)
          BASES.set(key(rel), { name: diff.base, text: baseText(text, diff.hunks) });
        else BASES.delete(key(rel));
        const v = view.current;
        if (!v || shown.current !== rel) return;
        const now = v.state.doc.toString(),
          base = BASES.get(key(rel));
        // The buffer with unsaved edits is marked against the base as typed; else the file's own
        // hunks.
        const typed = base && now !== (DISK.get(key(rel)) ?? "") ? lineHunks(base.text, now) : null;
        v.dispatch({ effects: setHunks.of(typed ?? diff.hunks) });
        editor.set({ vsBase: against(rel, now), bufferHunks: typed });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [st.active, sessionId, writes, reloads]);
  return { facts, park };
}
