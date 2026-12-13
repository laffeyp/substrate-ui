// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's centre: the open files' tab row and the active file in CodeMirror 6. The text comes
// from the server's file API (GET /api/session/<id>/file, which writes FILE_READ); the lines
// changed against main come from the per-file hunk read (GET /api/session/<id>/diff?path=) and are
// drawn inline: an added line in teal with + in its gutter, a removed one as a red line with −
// above where it stood. CodeMirror is mounted in a shadow root: its style loader (style-mod 4.1.4)
// writes <style> tags into a document, which the page's `style-src 'self'` refuses, and uses
// constructable stylesheets in a shadow root, which the policy does not cover. The buffer edits
// under the binding chosen in settings (vim or nano, editor/codemirror/key_bindings.ts), read-only
// for an ended session or a view-only pane. A buffer with unsaved changes is kept: a write landing
// on the record reads the file's facts and hunks again for the inspector but leaves the buffer as
// typed, and a buffer whose tab is left or closed is kept until it is saved.

import { MarkdownView } from "./MarkdownView";
import * as React from "react";
import { EditorView } from "@codemirror/view";
import { LOOK, type Look, type Scheme } from "../../surface/appearance/look";
import { followRanges, setFollowMarks } from "../../editor/codemirror/follow_marks";
import { CONF, languageOf, lookTheme, matchesFor } from "../../editor/codemirror/code_look";
import { groupEditor, groupLayout } from "../../editor/editor_groups";
import {
  ContextMenuOpenedSource,
  EditorConflictResolvedChoice,
  EditorFileSavedCommand,
} from "../../vocabulary/signals.gen";
import { isolateHistory } from "@codemirror/commands";
import { shell } from "../state/shell";
import { settings, type Binding } from "../../surface/viewer_settings";
import { bindingExtension } from "../../editor/codemirror/key_bindings";
import { vsBase } from "../../editor/status_line_text";
import { addItem, carriesChip } from "../../surface/input/attachment_chips";
import { openMenu } from "../../surface/context_menu";
import { BytesView, formOf, type ByteBuffer } from "./BytesView";
import { LinesView } from "./LinesView";
import { selectionChip } from "../../editor/selection_chip";
import {
  bindActiveGroup,
  HOOKS,
  activeBuffer,
  releaseActiveGroup,
} from "../../editor/focused_group";
import { moveTab, TAB_TYPE } from "../../editor/tabs";
import { Tab } from "./Tab";
import type { CentreContext } from "../../editor/centre/centre_context";
import { centreExtensions } from "../../editor/centre/centre_extensions";
import { useSave } from "./centre/use_save";
import { useFind } from "../../editor/centre/use_find";
import { useShownFile } from "../../editor/centre/use_shown_file";
import {
  BASES,
  DISK,
  MOUNTED,
  changeTo,
  onBufferEdit,
  setStoreSession,
  type BufferHandle,
} from "./buffers";

const SUNK = "#1a1c20";
const CHOICE: React.CSSProperties = {
  background: "#2e3138",
  color: "#d7dade",
  border: "none",
  borderRadius: 4,
  padding: "2px 10px",
  fontSize: 11,
  cursor: "pointer",
  fontFamily: "inherit",
};

export function Centre({
  paneId,
  sessionId,
  tabRow,
  group = 1,
}: {
  paneId: number;
  sessionId: string;
  tabRow: number;
  group?: number;
}): React.ReactElement {
  // This group's editor; the pane's own store while the group has the focus.
  const editor = groupEditor(paneId, group);
  const layout = groupLayout(paneId);
  const focused = React.useSyncExternalStore(
    layout.subscribe,
    () => layout.getSnapshot().focused === group,
    () => layout.getSnapshot().focused === group,
  );
  const st = React.useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const { binding, look, selectionMatches, scheme } = React.useSyncExternalStore(
    settings.subscribe,
    settings.getSnapshot,
    settings.getSnapshot,
  );
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<EditorView | null>(null);
  /** The path the view shows, so a read again of the same file keeps the caret. */
  const shown = React.useRef<string | null>(null);
  const key = (rel: string) => `${sessionId}\n${rel}`;
  const now = React.useRef<{ binding: Binding; look: Look; matches: boolean; scheme: Scheme }>({
    binding,
    look,
    matches: selectionMatches,
    scheme,
  });
  now.current = { binding, look, matches: selectionMatches, scheme };
  const outlineTimer = React.useRef<number | null>(null);
  const recount = React.useRef(false);
  /** The last jump the view took, so a read again of the file does not take it twice. */
  const jumped = React.useRef(0);
  const takeJump = () => {
    const j = editor.getSnapshot().jump,
      v = view.current;
    if (!j || j.n === jumped.current || !v || shown.current !== j.path) return;
    jumped.current = j.n;
    const at = v.state.doc.line(Math.min(j.line, v.state.doc.lines)).from;
    v.dispatch({
      selection: { anchor: at },
      effects: EditorView.scrollIntoView(at, { y: "center" }),
    });
  };
  // The record's tool results and hand writes: when one lands, the open file is read again, so the
  // centre and the inspector never describe a file the session has since changed.
  const writes =
    React.useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot).snapshots[
      paneId
    ]?.writeCount ?? 0;

  const unsaved = (rel: string | null) => !!rel && editor.getSnapshot().unsaved.includes(rel);
  const markUnsaved = (rel: string, on: boolean) => {
    const list = editor.getSnapshot().unsaved;
    if (on === list.includes(rel)) return;
    editor.set({ unsaved: on ? [...list, rel] : list.filter((x) => x !== rel) });
  };
  /** The buffer against the file's base, or null outside git. */
  const against = (rel: string, text: string) => {
    const b = BASES.get(key(rel));
    return b ? { base: b.name, ...vsBase(b.text, text) } : null;
  };
  const ctx: CentreContext = {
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
  };
  const { configured, listener } = centreExtensions(ctx, recount, outlineTimer);
  const { save, resolve, undoRedo, reloads } = useSave(ctx);

  const { facts, park } = useShownFile(ctx, st, writes, reloads, listener, configured);
  // The session's edits in flight on the file shown, marked where they will land and brought into
  // view; the marks go when the edit resolves.
  const followHere = st.follow.filter((f) => f.path === st.active);
  const followKey = JSON.stringify(followHere.map((f) => f.seq));
  React.useEffect(() => {
    const v = view.current;
    if (!v || shown.current !== st.active) return;
    const ranges = followRanges(v.state.doc, followHere);
    v.dispatch({
      effects: [
        setFollowMarks.of(ranges),
        ...(ranges.length ? [EditorView.scrollIntoView(ranges[0].from, { y: "center" })] : []),
      ],
    });
  }, [followKey, st.active]);
  // A search result on the file already shown moves the caret at once.
  React.useEffect(takeJump, [st.jump?.n]);
  // The binding chosen in settings applies to the buffer shown at once.
  React.useEffect(() => {
    view.current?.dispatch({ effects: CONF.binding.reconfigure(bindingExtension(binding, HOOKS)) });
  }, [binding]);
  // Match highlight, switched in settings, applies to the buffer shown at once.
  React.useEffect(() => {
    const rel = shown.current;
    const lang = rel ? languageOf(rel) : null;
    view.current?.dispatch({
      effects: CONF.matches.reconfigure(matchesFor(selectionMatches, lang?.name ?? null)),
    });
  }, [selectionMatches]);
  // The look chosen in settings applies to the buffer shown at once.
  React.useEffect(() => {
    view.current?.dispatch({ effects: CONF.look.reconfigure(lookTheme(look, scheme)) });
  }, [look, scheme]);
  const findImpl = useFind(ctx);
  const handle = React.useRef<BufferHandle>({
    session: () => sessionId,
    path: () => shown.current,
    state: () => view.current?.state ?? null,
    text: () => view.current?.state.doc.toString() ?? null,
    put: (text) => {
      const v = view.current;
      if (v && v.state.doc.toString() !== text)
        v.dispatch({ changes: changeTo(v.state.doc.toString(), text) });
    },
  }).current;
  React.useEffect(() => {
    MOUNTED.add(handle);
    return () => {
      MOUNTED.delete(handle);
    };
  }, [handle]);
  // The keys and the menu's save, undo and find act on the focused group.
  React.useEffect(() => {
    setStoreSession(sessionId);
    if (!focused) return;
    const mine = (command: EditorFileSavedCommand) => {
      void save(command);
    };
    bindActiveGroup(mine, undoRedo, findImpl, handle);
    return () => releaseActiveGroup(mine);
  });
  React.useEffect(
    () => () => {
      // Leaving the editor: the buffer on screen is kept for its tab (every file; unsaved edits in
      // BUFFERS).
      park();
      view.current?.destroy();
      view.current = null;
    },
    [],
  ); // the centre's own lifetime

  // The shown buffer as bytes, for hex, binary and octal: each byte one character.
  const byteBuffer = React.useMemo<ByteBuffer>(
    () => ({
      length: () => view.current?.state.doc.length ?? 0,
      slice: (from, to) => view.current?.state.sliceDoc(from, to) ?? "",
      disk: (from, to) =>
        (shown.current ? (DISK.get(key(shown.current)) ?? "") : "").slice(from, to),
      put: (offset, byte, fresh) => {
        view.current?.dispatch({
          changes: { from: offset, to: offset + 1, insert: String.fromCharCode(byte) },
          userEvent: "input.type",
          ...(fresh ? { annotations: isolateHistory.of("before") } : {}),
        });
      },
      subscribe: onBufferEdit,
    }),
    [sessionId],
  );
  const showing = facts && facts.path === st.active ? facts.file : null;
  // A file that is not text opens as its bytes, at any size. Up to the read limit it is the code's
  // buffer, shown as the code in its text form and as the bytes view in the others; over it the
  // bytes view reads the server. A text file over the read limit shows in the lines view,
  // read-only.
  const bytesFile = showing && showing.encoding === "binary" ? showing : null;
  const inBuffer = !!bytesFile && bytesFile.text !== null && shown.current === st.active;
  const asCode = inBuffer && st.active !== null && formOf(st.active) === "text";
  const largeText = !!showing && showing.text === null && !bytesFile;
  // The shown Markdown tab drawn rendered, from the buffer's text as it is now.
  const mdShown = !!st.active && st.rendered.includes(st.active) && !largeText && !bytesFile;
  const mdText = mdShown
    ? ((activeBuffer?.path() === st.active ? activeBuffer.text() : null) ?? showing?.text ?? null)
    : null;
  return (
    <div
      data-editor-area="centre"
      data-editor-group={String(group)}
      data-focused={focused ? "1" : "0"}
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        minWidth: 0,
        background: LOOK[look].ground,
        position: "relative",
      }}
    >
      <div
        data-editor-tabs={String(st.tabs.length)}
        style={{
          height: tabRow,
          flex: "none",
          background: SUNK,
          display: "flex",
          overflowX: "auto",
          overflowY: "hidden",
        }}
      >
        {st.tabs.map((rel) => (
          <Tab
            key={rel}
            rel={rel}
            active={rel === st.active}
            unsaved={st.unsaved.includes(rel)}
            paneId={paneId}
            group={group}
            lit={focused}
            ground={LOOK[look].ground}
          />
        ))}
      </div>
      {st.conflict && st.conflict === st.active && (
        <div
          data-save-conflict={st.conflict}
          style={{
            display: "flex",
            gap: 14,
            alignItems: "center",
            padding: "6px 14px",
            background: SUNK,
            borderBottom: "1px solid rgba(255,255,255,.055)",
            fontSize: 11,
            color: "#b9bec5",
            flex: "none",
          }}
        >
          <span>
            {st.conflict.slice(st.conflict.lastIndexOf("/") + 1)} changed on disk since it was read;
            the save was not written
          </span>
          <span style={{ marginLeft: "auto" }} />
          <button
            data-conflict-choice="reload"
            onClick={() => resolve(EditorConflictResolvedChoice.RELOAD)}
            style={CHOICE}
          >
            reload
          </button>
          <button
            data-conflict-choice="overwrite"
            onClick={() => resolve(EditorConflictResolvedChoice.OVERWRITE)}
            style={CHOICE}
          >
            overwrite
          </button>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <div
          ref={host}
          data-editor-code={st.active ?? ""}
          data-binding={binding}
          onContextMenu={(e) => {
            const chip = selectionChip();
            if (chip) openMenu(e, ContextMenuOpenedSource.CODE, [addItem(paneId, chip)], paneId);
          }}
          // A chip's drag is not for the code; stopped here, before the editor's own drop puts its
          // path in the file. A dragged tab never reaches the code (CodeMirror would paste its
          // path); it moves to this group.
          onDragOverCapture={(e) => {
            if (Array.from(e.dataTransfer.types).includes(TAB_TYPE)) {
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "move";
            } else if (carriesChip(e.dataTransfer)) {
              e.stopPropagation();
              e.dataTransfer.dropEffect = "none";
            }
          }}
          onDropCapture={(e) => {
            const raw = e.dataTransfer.getData(TAB_TYPE);
            if (raw) {
              e.preventDefault();
              e.stopPropagation();
              const tab = JSON.parse(raw) as { paneId: number; group: number; rel: string };
              if (tab.paneId === paneId) moveTab(paneId, tab.group, group, tab.rel);
            } else if (carriesChip(e.dataTransfer)) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          style={{
            position: "absolute",
            inset: 0,
            display:
              st.active && !largeText && (!bytesFile || asCode) && !mdShown ? "block" : "none",
          }}
        />
        {/* A Markdown tab switched to its rendered form; the code stays mounted under it, holding
         * the buffer. */}
        {mdShown && st.active && (
          <MarkdownView
            key={st.active}
            text={mdText ?? ""}
            paneId={paneId}
            sessionId={sessionId}
            file={st.active}
          />
        )}
        {/* A file within the limit waits for its buffer to be placed, so the view mounts (and
         * records its opening) once. */}
        {bytesFile && st.active && (bytesFile.text === null || inBuffer) && (
          <BytesView
            sessionId={sessionId}
            path={st.active}
            size={bytesFile.size}
            paneId={paneId}
            buffer={inBuffer ? byteBuffer : undefined}
            hidden={asCode}
            store={editor}
          />
        )}
        {largeText && st.active && <LinesView sessionId={sessionId} path={st.active} />}
      </div>
      {!st.active && (
        <div
          data-editor-empty={String(group)}
          style={{
            position: "absolute",
            top: tabRow + 40,
            left: 0,
            right: 0,
            textAlign: "center",
            color: "#4a4e55",
            fontSize: 11,
            pointerEvents: "none",
          }}
        >
          open a file from the tree, or drag a tab here
        </div>
      )}
    </div>
  );
}
