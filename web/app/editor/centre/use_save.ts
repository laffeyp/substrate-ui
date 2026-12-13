// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The centre's save, its conflict's choice and its undo routing.

import * as React from "react";
import { Transaction } from "@codemirror/state";
import { redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { HISTORY_VIEW } from "../../../views/workspace_calls";
import { SAVE_KEY, historyStep } from "../../../editor/focused_group";
import { BUFFERS, DISK, ENDS, SHAS, codecOf, normal, wrote } from "../buffers";
import { daemonFetch } from "../../../transport/daemon_requests";
import { emit as emitSignal } from "../../../instrumentation/signal_emitter";
import {
  EditorConflictResolvedChoice,
  EditorFileSavedCommand,
  EditorKeyRefusedReason,
  Signal,
  UndoRoutedTo,
} from "../../../vocabulary/signals.gen";
import type { CentreContext } from "../../../editor/centre/centre_context";

export function useSave(ctx: CentreContext) {
  const { paneId, sessionId, editor, view, shown, key, unsaved, markUnsaved } = ctx;
  /** The command whose save met the stale file, for an overwrite; a reload reads the file again. */
  const conflictCommand = React.useRef<EditorFileSavedCommand>(EditorFileSavedCommand.MENU_S);
  const [reloads, setReloads] = React.useState(0);
  // Saving: on command only, one FileWritten per save, through PUT …/file with the SHA-256 the
  // buffer read; a file changed on disk since is refused (409) and the offer to reload or overwrite
  // is drawn. `step`: a HISTORY step, saved with view "history" and no EDITOR_FILE_SAVED (not a
  // save command).
  const save = async (
    command: EditorFileSavedCommand,
    overwrite = false,
    step = false,
  ): Promise<void> => {
    const rel = shown.current,
      v = view.current;
    if (!rel || !v || editor.getSnapshot().active !== rel) {
      emitSignal(
        Signal.EDITOR_KEY_REFUSED,
        { key: SAVE_KEY[command], reason: EditorKeyRefusedReason.NO_FILE },
        { pane_id: paneId },
      );
      return;
    }
    const sent = v.state.doc.toString();
    const end = ENDS.get(key(rel)) ?? "\n";
    const body = {
      text: end === "\n" ? sent : sent.replace(/\n/g, end),
      view: step ? HISTORY_VIEW : "editor",
      encoding: codecOf(key(rel)),
      ...(overwrite ? {} : { base_sha256: SHAS.get(key(rel)) }),
    };
    wrote(key(rel));
    const r = await daemonFetch(
      `/api/session/${encodeURIComponent(sessionId)}/file?path=${encodeURIComponent(rel)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    ).finally(() => wrote(key(rel)));
    if (r.ok) {
      const out = (await r.json()) as { sha256: string };
      DISK.set(key(rel), sent);
      SHAS.set(key(rel), out.sha256);
      // The file is the saved text now, for the inspector, even when no record entry lands to read
      // it again.
      const facts = editor.getSnapshot().file;
      if (facts && facts.path === rel) editor.set({ file: { ...facts, text: sent } });
      // Typing during the save stays unsaved.
      if (view.current && shown.current === rel)
        markUnsaved(rel, view.current.state.doc.toString() !== sent);
      if (view.current && shown.current === rel && view.current.state.doc.toString() === sent)
        editor.set({ bufferHunks: null });
      if (editor.getSnapshot().conflict === rel) editor.set({ conflict: null });
      if (!step) emitSignal(Signal.EDITOR_FILE_SAVED, { command }, { pane_id: paneId });
    } else if (r.status === 409) {
      conflictCommand.current = command;
      editor.set({ conflict: rel });
      emitSignal(Signal.EDITOR_SAVE_CONFLICTED, {}, { pane_id: paneId });
    }
  };
  const resolve = (choice: EditorConflictResolvedChoice) => {
    const rel = editor.getSnapshot().conflict;
    if (!rel) return;
    emitSignal(Signal.EDITOR_CONFLICT_RESOLVED, { choice }, { pane_id: paneId });
    if (choice === EditorConflictResolvedChoice.OVERWRITE) {
      void save(conflictCommand.current, true);
      return;
    }
    // Reload: the buffer is dropped and the file read again.
    BUFFERS.delete(key(rel));
    markUnsaved(rel, false);
    editor.set({ conflict: null });
    setReloads((n) => n + 1);
  };
  // The undo boundary: the buffer's undo while it has unsaved changes, its redo while its redo
  // stack has steps; after that, HISTORY's steps: the step's text goes into the buffer outside its
  // own undo history and is saved with view "history".
  const undoRedo = (direction: "undo" | "redo"): UndoRoutedTo => {
    const v = view.current,
      rel = shown.current;
    if (!v || !rel || editor.getSnapshot().active !== rel) return UndoRoutedTo.NONE;
    if (direction === "undo" && unsaved(rel) && undoDepth(v.state) > 0 && undo(v))
      return UndoRoutedTo.BUFFER;
    if (direction === "redo" && redoDepth(v.state) > 0 && redo(v)) return UndoRoutedTo.BUFFER;
    if (unsaved(rel)) return UndoRoutedTo.NONE;
    const text = historyStep?.(direction === "undo") ?? null;
    if (text === null) return UndoRoutedTo.NONE;
    // A file that is not text takes the step's bytes as they are.
    const bytes = editor.getSnapshot().file?.encoding === "binary";
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: bytes ? text : normal(text) },
      annotations: Transaction.addToHistory.of(false),
    });
    void save(EditorFileSavedCommand.MENU_S, false, true);
    return UndoRoutedTo.HISTORY;
  };
  return { save, resolve, undoRedo, reloads };
}
