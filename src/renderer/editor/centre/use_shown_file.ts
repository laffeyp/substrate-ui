// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The file the centre shows: placing it in the view, parking it for its tab, and reading it when
// the tab, session, recorded change, file watch or reload asks.

import * as React from "react";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import { search, setSearchQuery } from "@codemirror/search";
import { baseText } from "../status_line_text";
import { lineHunks, type Hunk } from "../../views/line_diff";
import type { EditorState as EditorStoreState } from "../editor_pane_state";
import { findCount, findMarks, queryOf, scopeField } from "../codemirror/find";
import { firstChange, followField } from "../codemirror/follow_marks";
import { outlineOf } from "../codemirror/outline";
import { hunkExtension, setHunks } from "../codemirror/change_marks";
import {
  BYTE_TEXT,
  CONF,
  READ_ONLY,
  THEME,
  languageOf,
  lookTheme,
  matchesFor,
} from "../codemirror/code_look";
import { bindingExtension } from "../codemirror/key_bindings";
import { HOOKS } from "../focused_group";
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
} from "../../app/editor/buffers";
import { daemonEvents, daemonFetch } from "../../transport/daemon_requests";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import { DiffReadBase, Signal } from "../../vocabulary/signals.gen";
import type { CentreContext } from "./centre_context";

const WATCH_COALESCE_MS = 100;

function includesPath(data: string, path: string): boolean {
  try {
    const frame = JSON.parse(data) as { changes?: { path?: string }[] } | null;
    return Array.isArray(frame?.changes) && frame.changes.some((change) => change?.path === path);
  } catch {
    return false;
  }
}

export function useShownFile(
  ctx: CentreContext,
  st: EditorStoreState,
  workspaceChangeCount: number,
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
  const shownLanded = React.useRef<number | null>(null);
  const [facts, setFacts] = React.useState<{ path: string; file: FileFacts } | null>(null);
  const [fileWatchRevision, setFileWatchRevision] = React.useState(0);
  const watchStarted = React.useRef(Promise.resolve());

  React.useLayoutEffect(() => {
    const activePath = st.active;
    if (!activePath) return;
    const watch = daemonEvents(`/api/session/${encodeURIComponent(sessionId)}/files/watch`);
    let startRead: (() => void) | undefined;
    watchStarted.current = new Promise<void>((resolve) => {
      startRead = resolve;
    });
    const releaseRead = () => {
      startRead?.();
      startRead = undefined;
    };
    let pending: number | undefined;
    const queueRead = () => {
      if (pending !== undefined) return;
      pending = window.setTimeout(() => {
        pending = undefined;
        setFileWatchRevision((revision) => revision + 1);
      }, WATCH_COALESCE_MS);
    };
    watch.onmessage = ({ data }: MessageEvent<string>) => {
      if (includesPath(data, activePath)) queueRead();
    };
    watch.addEventListener("ready", () => {
      if (startRead) releaseRead();
      else queueRead();
    });
    watch.addEventListener("error", releaseRead);
    return () => {
      releaseRead();
      window.clearTimeout(pending);
      watch.close();
    };
  }, [sessionId, st.active]);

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
    if (switched) {
      if (keptScroll) view.current.dispatch({ effects: keptScroll });
      else view.current.scrollDOM.scrollTop = 0;
    }
    if (switched) {
      const ms = Math.round(performance.now() - opts.asked);
      queueMicrotask(() => emitSignal(Signal.EDITOR_FILE_SHOWN, { ms }, { pane_id: paneId }));
    }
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
    if (editor.getSnapshot().focusOnOpen === rel) {
      editor.set({ focusOnOpen: null });
      view.current.focus();
    }
    SHOWN.set(key(rel), { state: view.current.state, file });
  };
  const park = () => {
    const prev = shown.current,
      v = view.current;
    if (!prev || !v) return;
    if (unsaved(prev)) BUFFERS.set(key(prev), v.state);
    const kept = SHOWN.get(key(prev));
    if (kept) SHOWN.set(key(prev), { ...kept, state: v.state, scroll: v.scrollSnapshot() });
  };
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
    const asked = performance.now();
    const read = (path: string) =>
      watchStarted.current.then(() => {
        if (!live) throw new Error("The shown file changed before its watch opened");
        return daemonFetch(path);
      });
    const fileRead = read(`/api/session/${sid}/file?path=${q}&as=latin-1`).then(
      (r) => r.json() as Promise<FileFacts>,
    );
    const diffRead = read(`/api/session/${sid}/diff?path=${q}`).then((r) =>
      r.ok ? (r.json() as Promise<{ hunks: Hunk[]; base: string }>) : NO_DIFF,
    );
    const stale = () => !live || (WRITES.get(key(rel)) ?? 0) !== writesAtRead;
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
        if (shown.current === rel && view.current && unsaved(rel)) return;
        if (shown.current && shown.current !== rel) park();
        const bytes = file.encoding === "binary";
        const lang = bytes ? null : languageOf(rel);
        const text = bytes ? file.text : normal(file.text);
        const record = () => {
          DISK.set(key(rel), text);
          if (file.sha256) SHAS.set(key(rel), file.sha256);
          ENDS.set(key(rel), bytes ? "\n" : lineEnd(file.text!));
          CODECS.set(key(rel), WRITE_CODEC[file.encoding ?? "utf-8"] ?? "utf-8");
          if (diff.base && diff.base !== DiffReadBase.NONE && diff.base !== DiffReadBase.NO_COMMIT)
            BASES.set(key(rel), { name: diff.base, text: baseText(text, diff.hunks) });
          else BASES.delete(key(rel));
        };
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
          const prev = shown.current === rel && view.current ? view.current.state : null;
          const keep = prev
            ? Math.min(
                prev.doc.lineAt(prev.selection.main.head).number,
                file.text.split("\n").length,
              )
            : 1;
          const landed = editor.getSnapshot().followLanded;
          if (prev && landed && landed.path === rel && landed.seq !== shownLanded.current) {
            shownLanded.current = landed.seq;
            landedLine = firstChange(prev.doc.toString(), text);
          }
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
    Promise.all([fileRead, diffRead])
      .then(([file, diff]) => {
        if (stale()) return;
        DIFFS.set(key(rel), diff);
        editor.set({ hunks: diff.hunks });
        if (file.text === null) return;
        const text = file.encoding === "binary" ? file.text : normal(file.text);
        if (diff.base && diff.base !== DiffReadBase.NONE && diff.base !== DiffReadBase.NO_COMMIT)
          BASES.set(key(rel), { name: diff.base, text: baseText(text, diff.hunks) });
        else BASES.delete(key(rel));
        const v = view.current;
        if (!v || shown.current !== rel) return;
        const now = v.state.doc.toString(),
          base = BASES.get(key(rel));
        const typed = base && now !== (DISK.get(key(rel)) ?? "") ? lineHunks(base.text, now) : null;
        v.dispatch({ effects: setHunks.of(typed ?? diff.hunks) });
        editor.set({ vsBase: against(rel, now), bufferHunks: typed });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [st.active, sessionId, workspaceChangeCount, fileWatchRevision, reloads]);
  return { facts, park };
}
