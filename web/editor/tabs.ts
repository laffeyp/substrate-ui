// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's tab actions: open, close, split, move, close a group, and show a Markdown tab
// rendered.

import { emit as emitSignal } from "../instrumentation/signal_emitter";
import {
  EditorFileOpenedHow,
  EditorGroupClosedHow,
  EditorGroupOpenedDir,
  EditorGroupOpenedHow,
  EditorKeyRefusedReason,
  EditorMarkdownShownForm,
  Signal,
} from "../vocabulary/signals.gen";
import { editorFor } from "./editor_pane_state";
import {
  closeEditorGroup,
  focusGroup,
  groupHolding,
  groupLayout,
  splitEditorGroup,
} from "./editor_groups";
import { SHOWN, bufferKey, storeSession } from "../app/editor/buffers";

export function openFile(
  rel: string,
  paneId: number,
  how: EditorFileOpenedHow = EditorFileOpenedHow.TREE,
  line?: number,
  show = true,
): void {
  const holder = groupHolding(paneId, rel);
  if (holder !== null && show) focusGroup(paneId, holder);
  const editor = editorFor(paneId);
  const st = editor.getSnapshot();
  const tabs = st.tabs.includes(rel) ? st.tabs : [...st.tabs, rel];
  const recent = [rel, ...st.recent.filter((p) => p !== rel)].slice(0, 20);
  editor.set({
    tabs,
    recent,
    active: show || !st.active ? rel : st.active,
    ...(line && show ? { jump: { path: rel, line, n: (st.jump?.n ?? 0) + 1 } } : {}),
  });
  if (!st.tabs.includes(rel))
    emitSignal(Signal.EDITOR_FILE_OPENED, { how, tab_count: tabs.length }, { pane_id: paneId });
}

export function splitGroup(
  paneId: number,
  dir: "right" | "down",
  how: EditorGroupOpenedHow,
  key = dir === "right" ? "Meta+d" : "Meta+Shift+D",
): void {
  const made = splitEditorGroup(paneId, dir);
  if (!made) {
    emitSignal(
      Signal.EDITOR_KEY_REFUSED,
      { key, reason: EditorKeyRefusedReason.SPLIT_LIMIT },
      { pane_id: paneId },
    );
    return;
  }
  emitSignal(
    Signal.EDITOR_GROUP_OPENED,
    {
      groups: made.groups,
      dir: dir === "right" ? EditorGroupOpenedDir.RIGHT : EditorGroupOpenedDir.DOWN,
      how,
    },
    { pane_id: paneId },
  );
}

export function moveTab(paneId: number, from: number, to: number, rel: string): void {
  if (from === to) return;
  focusGroup(paneId, from);
  const src = editorFor(paneId),
    st = src.getSnapshot();
  const at = st.tabs.indexOf(rel);
  if (at < 0) return;
  const tabs = st.tabs.filter((x) => x !== rel);
  const rendered = st.rendered.includes(rel);
  src.set({
    tabs,
    rendered: st.rendered.filter((x) => x !== rel),
    active: st.active === rel ? (tabs[Math.min(at, tabs.length - 1)] ?? null) : st.active,
  });
  focusGroup(paneId, to);
  const dst = editorFor(paneId),
    dt = dst.getSnapshot();
  dst.set({
    tabs: [...dt.tabs, rel],
    active: rel,
    rendered: rendered ? [...dt.rendered, rel] : dt.rendered,
  });
  const groups = groupLayout(paneId).getSnapshot().cells.length;
  emitSignal(Signal.EDITOR_TAB_MOVED, { groups }, { pane_id: paneId });
  if (!tabs.length && closeEditorGroup(paneId, from))
    emitSignal(
      Signal.EDITOR_GROUP_CLOSED,
      { groups: groups - 1, how: EditorGroupClosedHow.MOVED },
      { pane_id: paneId },
    );
}

export const TAB_TYPE = "application/x-substrate-tab";

export function showMarkdown(rel: string, paneId: number, rendered: boolean): void {
  const editor = editorFor(paneId);
  const was = editor.getSnapshot().rendered;
  if (was.includes(rel) === rendered) return;
  editor.set({ rendered: rendered ? [...was, rel] : was.filter((x) => x !== rel) });
  emitSignal(
    Signal.EDITOR_MARKDOWN_SHOWN,
    { form: rendered ? EditorMarkdownShownForm.RENDERED : EditorMarkdownShownForm.SOURCE },
    { pane_id: paneId },
  );
}

export function closeFile(rel: string, paneId: number): void {
  const editor = editorFor(paneId);
  const st = editor.getSnapshot();
  const at = st.tabs.indexOf(rel);
  if (at < 0) return;
  const tabs = st.tabs.filter((x) => x !== rel);
  if (storeSession) SHOWN.delete(bufferKey(storeSession, rel));
  editor.set({
    tabs,
    rendered: st.rendered.filter((x) => x !== rel),
    active: st.active === rel ? (tabs[Math.min(at, tabs.length - 1)] ?? null) : st.active,
  });
  emitSignal(Signal.EDITOR_FILE_CLOSED, { tab_count: tabs.length }, { pane_id: paneId });
  if (!tabs.length) closeFocusedGroup(paneId, EditorGroupClosedHow.LAST_TAB);
}

export function closeFocusedGroup(paneId: number, how: EditorGroupClosedHow): boolean {
  const lay = groupLayout(paneId).getSnapshot();
  if (lay.cells.length < 2) return false;
  for (const t of editorFor(paneId).getSnapshot().tabs)
    if (storeSession) SHOWN.delete(bufferKey(storeSession, t));
  if (!closeEditorGroup(paneId, lay.focused)) return false;
  emitSignal(
    Signal.EDITOR_GROUP_CLOSED,
    { groups: lay.cells.length - 1, how },
    { pane_id: paneId },
  );
  return true;
}

export const MARKDOWN = /\.(md|markdown|mdx)$/i;
