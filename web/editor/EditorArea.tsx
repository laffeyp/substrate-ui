// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor view: ⌘⇧E shows it over the whole window on the focused pane's session. Four areas:
// the left column (the files tree, search, open files and activity), the centre (the editor groups
// and the status line), the right column (the inspector, or the meta pane) and, under the centre
// only, the substrate terminal: the pane's transcript, activity line and input bar (the prompt is
// in every view). Columns resize, fold to rails (the terminal to a sill), the terminal docks right,
// the sides swap, and focus folds everything but the prompt.

import * as React from "react";
import { TranscriptView } from "../views/transcript/TranscriptView";
import { LOOK, transcriptVars } from "../surface/appearance/look";
import { transcriptTypeStyle } from "../surface/appearance/terminal_typography";
import { SessionBarLine } from "../views/SessionBarLine";
import { BackgroundTaskRows } from "../views/BackgroundTaskRows";
import { FindBar } from "../surface/FindBar";
import { InputBar } from "../surface/input/InputBar";
import { paneInput, setText } from "../surface/input/input_draft";
import { setFindScope } from "../surface/find";
import { FileTree } from "./FileTree";
import { SearchTab } from "./WorkspaceSearch";
import { ActivityTab, OpenTab } from "./OpenAndActivityTabs";
import { QuickOpen } from "./QuickOpen";
import { EditorCentre } from "./EditorCentre";
import { EditFollow } from "./EditFollow";
import { foldColumn, type Column } from "./editor_layout";
import { moveTab, TAB_TYPE } from "./tabs";
import { StatusLine } from "./StatusLine";
import { trackList } from "../surface/tiling";
import {
  ANCHOR_CELL,
  ANCHOR_ONE,
  ANCHOR_ZERO,
  encodeAnchor,
  encodeAnchor2,
  encodeAnchor3,
} from "./instrumentation/pixel_anchor";
import { Inspector } from "./Inspector";
import { MetaView } from "../views/MetaView";
import { ADD_HINT } from "../surface/control_notes";
import { editor as shownEditor, editorFor, showEditorFor } from "./editor_pane_state";
import { focusGroup, groupLayout } from "./editor_groups";
/** The shown pane's editor, for code here that holds no pane. */
const editor = shownEditor;
import { settings } from "../surface/viewer_settings";
import { clampSize, loadSizes, saveSizes, type EditorSizes } from "./column_sizes";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import {
  EditorColumnFoldedCause,
  EditorColumnResizedColumn,
  EditorColumnResizedEnded,
  Signal,
} from "../vocabulary/signals.gen";
import { shell } from "../app/state/shell";

const RAIL = 26;
const GLYPH: React.CSSProperties = {
  color: "#62676f",
  fontSize: 10,
  cursor: "pointer",
  padding: "0 4px",
  flex: "none",
};

/** A folded side column: 26 px of the sunk surface with its unfold mark and a vertical label. */
function Rail({
  column,
  label,
  start,
  paneId,
}: {
  column: Column;
  label: string;
  start: boolean;
  paneId: number;
}): React.ReactElement {
  return (
    <div
      data-editor-rail={column}
      onClick={() => foldColumn(column, false, EditorColumnFoldedCause.RAIL, paneId)}
      title={label.toLowerCase()}
      style={{
        width: RAIL,
        flex: "none",
        background: SUNK,
        [start ? "borderRight" : "borderLeft"]: DIVIDER,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        cursor: "pointer",
        minHeight: 0,
      }}
    >
      <div
        style={{
          height: EDITOR_SIZES.tabRow,
          display: "flex",
          alignItems: "center",
          color: "#62676f",
          fontSize: 10,
        }}
      >
        {start ? "▸" : "◂"}
      </div>
      <div
        style={{
          writingMode: "vertical-rl",
          transform: start ? "rotate(180deg)" : undefined,
          ...LABEL,
          marginTop: 6,
        }}
      >
        {label}
      </div>
    </div>
  );
}

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** A divider's grab zone: 6 px over the 1 px line between two areas. */
function Handle({
  column,
  across,
  onGrab,
}: {
  column: keyof EditorSizes;
  across: boolean;
  onGrab: (column: keyof EditorSizes, ev: React.PointerEvent) => void;
}): React.ReactElement {
  return (
    <div
      style={{
        position: "relative",
        flex: "none",
        width: across ? undefined : 0,
        height: across ? 0 : undefined,
        zIndex: 2,
      }}
    >
      <div
        data-editor-resize={column === "side" ? "bottom" : column}
        onPointerDown={(ev) => onGrab(column, ev)}
        style={
          across
            ? { position: "absolute", left: 0, right: 0, top: -3, height: 6, cursor: "row-resize" }
            : { position: "absolute", top: 0, bottom: 0, left: -3, width: 6, cursor: "col-resize" }
        }
      />
    </div>
  );
}

/** The pixel anchor (web/editor/instrumentation/pixel_anchor.ts): the last EDITOR_DRAWN record
 *  painted as a strip of cells at the view's bottom-left corner, a step off the sunk surface. */
function AnchorStrip(): React.ReactElement | null {
  const st = React.useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  if (!st.anchor) return null;
  // The second row, one cell above the first, carries the tab and inspector counts; the third,
  // above it, the buffer's state.
  return (
    <div
      data-editor-anchor={String(st.anchor.seq)}
      aria-hidden="true"
      style={{
        position: "absolute",
        left: 0,
        bottom: 0,
        display: "flex",
        flexDirection: "column",
        pointerEvents: "none",
        zIndex: 1,
      }}
    >
      {st.anchor3 && (
        <div
          data-editor-anchor3={String(st.anchor3.seq)}
          style={{ display: "flex", height: ANCHOR_CELL }}
        >
          {encodeAnchor3(st.anchor3).map((bit, i) => (
            <div
              key={i}
              style={{
                width: ANCHOR_CELL,
                height: ANCHOR_CELL,
                background: bit ? ANCHOR_ONE : ANCHOR_ZERO,
              }}
            />
          ))}
        </div>
      )}
      {st.anchor2 && (
        <div
          data-editor-anchor2={String(st.anchor2.seq)}
          style={{ display: "flex", height: ANCHOR_CELL }}
        >
          {encodeAnchor2(st.anchor2).map((bit, i) => (
            <div
              key={i}
              style={{
                width: ANCHOR_CELL,
                height: ANCHOR_CELL,
                background: bit ? ANCHOR_ONE : ANCHOR_ZERO,
              }}
            />
          ))}
        </div>
      )}
      <div style={{ display: "flex", height: ANCHOR_CELL }}>
        {encodeAnchor(st.anchor).map((bit, i) => (
          <div
            key={i}
            style={{
              width: ANCHOR_CELL,
              height: ANCHOR_CELL,
              background: bit ? ANCHOR_ONE : ANCHOR_ZERO,
            }}
          />
        ))}
      </div>
    </div>
  );
}

const SUNK = "#1a1c20";
const SELECT = "#2e3138";
const DIVIDER = "1px solid #2d2f33";
const LABEL: React.CSSProperties = {
  fontSize: 10,
  letterSpacing: ".08em",
  color: "#62676f",
  whiteSpace: "nowrap",
};

/** The editor's sizes, in CSS px. `centreMin`: the centre, which holds the prompt, narrows last;
 *  below 210 + 300 + 240 px the side columns shrink in proportion to their widths, since at the
 *  window's 504 px minimum they would cover the prompt. */
export const EDITOR_SIZES = {
  left: 210,
  right: 300,
  bottom: 176,
  tabRow: 26,
  centreMin: 240,
} as const;

/** The left column's foot: the workspace, home written `~`, and its shape (`~/code/crumb ·
 * worktree`). */
export function workspaceFoot(path: string | null, shape: string | null): string {
  const where = (path || "").replace(/^\/Users\/[^/]+/, "~");
  return [where, shape].filter(Boolean).join(" · ");
}

export function EditorArea({
  paneId,
  fontSize,
  sessionId,
  workspace,
  shape,
}: {
  paneId: number;
  fontSize: number;
  sessionId: string;
  workspace: string | null;
  shape: string | null;
}): React.ReactElement {
  showEditorFor(paneId, sessionId);
  const editor = editorFor(paneId);
  // Each side column's width and the terminal's height follow a drag of their edge, are kept per
  // mode, and each finished drag is one EDITOR_COLUMN_RESIZED.
  const [sizes, setSizes] = React.useState<EditorSizes>(() => loadSizes("code", storage()));
  const ed = React.useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const { look, scheme, terminalType } = React.useSyncExternalStore(
    settings.subscribe,
    settings.getSnapshot,
    settings.getSnapshot,
  );
  const { folded, dock, swapped } = ed;
  const snap = React.useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
    .snapshots[paneId];
  const parked = !!snap?.parkReason;
  const viewRef = React.useRef<HTMLDivElement>(null);
  // Which edge of the view each side column sits on: files at the start unless the sides are
  // swapped.
  const atStart = { left: !swapped, right: swapped };
  const grab = (column: keyof EditorSizes, ev: React.PointerEvent) => {
    ev.preventDefault();
    const el = ev.currentTarget as HTMLElement;
    el.setPointerCapture(ev.pointerId);
    const start = { x: ev.clientX, y: ev.clientY, size: sizes[column] };
    let now = sizes;
    const move = (e: PointerEvent) => {
      const rect = viewRef.current!.getBoundingClientRect();
      const dx = e.clientX - start.x;
      const delta =
        column === "bottom"
          ? start.y - e.clientY
          : column === "side"
            ? -dx
            : atStart[column]
              ? dx
              : -dx;
      now = {
        ...now,
        [column]: clampSize(
          column,
          start.size + delta,
          now,
          { width: rect.width, height: rect.height },
          dock === "right",
        ),
      };
      setSizes(now);
    };
    // The drag ends when the pointer capture ends, which follows a pointerup and also any loss of
    // capture without one (MDN, lostpointercapture). Ended only by a pointerup, a drag whose
    // pointerup never reached the handle would keep its listeners, and a later hover over the
    // handle would go on resizing.
    let released = false,
      cancelled = false;
    const up = () => {
      released = true;
    };
    const cancel = () => {
      cancelled = true;
    };
    const end = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("lostpointercapture", end);
      const ended = released
        ? EditorColumnResizedEnded.POINTERUP
        : cancelled
          ? EditorColumnResizedEnded.CANCELLED
          : !document.hasFocus()
            ? EditorColumnResizedEnded.BLURRED
            : EditorColumnResizedEnded.CAPTURE_LOST;
      saveSizes("code", now, storage());
      // The terminal's size is reported as `bottom` docked either way (vocabulary v0.29,
      // EDITOR_COLUMN_RESIZED).
      emitSignal(
        Signal.EDITOR_COLUMN_RESIZED,
        {
          column: (column === "side" ? "bottom" : column) as EditorColumnResizedColumn,
          size: now[column],
          ended,
        },
        { pane_id: paneId },
      );
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("lostpointercapture", end);
  };

  // The left column's tabs: files, search, open and activity. Files and search stay mounted, so the
  // tree keeps its open folders and the search its results while another is shown; open and
  // activity read the store and the record each time they draw.
  const tab = ed.leftTab;
  const tabStyle = (lit: boolean): React.CSSProperties => ({
    padding: "1px 5px",
    borderRadius: 4,
    fontSize: 10.5,
    whiteSpace: "nowrap",
    cursor: "pointer",
    ...(lit ? { background: SELECT, color: "#d7dade" } : { color: "#62676f" }),
  });
  const filesColumn = (start: boolean) =>
    folded.left ? (
      <Rail column="left" label={tab.toUpperCase()} start={start} paneId={paneId} />
    ) : (
      <div
        data-editor-area="left"
        data-left-tab={tab}
        style={{
          flex: `0 1 ${sizes.left}px`,
          minWidth: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          background: SUNK,
          [start ? "borderRight" : "borderLeft"]: DIVIDER,
          minHeight: 0,
        }}
      >
        <div
          style={{
            height: EDITOR_SIZES.tabRow,
            flex: "none",
            display: "flex",
            alignItems: "center",
            padding: "0 6px",
            gap: 0,
            borderBottom: "1px solid rgba(255,255,255,.055)",
            whiteSpace: "nowrap",
            minWidth: 0,
          }}
        >
          <span
            data-editor-left-tab="files"
            data-on={tab === "files" ? "1" : "0"}
            onClick={() => editor.set({ leftTab: "files" })}
            style={tabStyle(tab === "files")}
          >
            files
          </span>
          <span
            data-editor-left-tab="search"
            data-on={tab === "search" ? "1" : "0"}
            title="search the workspace (⌘⇧F)"
            onClick={() => editor.set({ leftTab: "search" })}
            style={tabStyle(tab === "search")}
          >
            search
          </span>
          <span
            data-editor-left-tab="open"
            data-on={tab === "open" ? "1" : "0"}
            title="the files open in the editor"
            onClick={() => editor.set({ leftTab: "open" })}
            style={tabStyle(tab === "open")}
          >
            open
          </span>
          <span
            data-editor-left-tab="activity"
            data-on={tab === "activity" ? "1" : "0"}
            title="every file the session touched, newest first"
            onClick={() => editor.set({ leftTab: "activity" })}
            style={tabStyle(tab === "activity")}
          >
            activity
          </span>
          <span style={{ flex: 1 }} />
          <span
            data-editor-fold="left"
            title={`fold the ${tab} (⌥⌘L)`}
            onClick={() => foldColumn("left", true, EditorColumnFoldedCause.RAIL, paneId)}
            style={{ ...GLYPH, padding: "0 0 0 4px" }}
          >
            {start ? "◂" : "▸"}
          </span>
        </div>
        <div
          data-editor-tree="1"
          style={{
            flex: 1,
            overflow: "auto",
            minHeight: 0,
            display: tab === "files" ? undefined : "none",
          }}
        >
          <FileTree key={sessionId} sessionId={sessionId} paneId={paneId} />
        </div>
        <div
          style={{
            flex: 1,
            minHeight: 0,
            minWidth: 0,
            flexDirection: "column",
            display: tab === "search" ? "flex" : "none",
          }}
        >
          <SearchTab key={sessionId} sessionId={sessionId} paneId={paneId} />
        </div>
        {tab === "open" && <OpenTab />}
        {tab === "activity" && <ActivityTab paneId={paneId} workspace={workspace} />}
        {tab === "search" ? (
          <div
            data-editor-search-keys="1"
            style={{
              flex: "none",
              padding: "6px 12px 8px",
              borderTop: DIVIDER,
              fontSize: 10,
              color: "#4a4e55",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            ⌘⇧F · ↵ next · ⌘⇧↵ replace all
          </div>
        ) : (
          <div
            data-editor-workspace="1"
            title={workspace || ""}
            style={{
              flex: "none",
              padding: "6px 12px 8px",
              borderTop: DIVIDER,
              fontSize: 10.5,
              color: "#62676f",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {workspaceFoot(workspace, shape)}
          </div>
        )}
      </div>
    );
  // The right column: the inspector (its width the column's, 300 px at first), or, with ⌘M, the
  // meta pane opened inside the editor view at 400 px.
  const metaOpen = ed.showing === "meta";
  const events = snap?.envelopeCount ?? 0;
  const inspectorColumn = (start: boolean) =>
    folded.right ? (
      <Rail column="right" label={metaOpen ? "META" : "INSPECTOR"} start={start} paneId={paneId} />
    ) : (
      <div
        data-editor-area="right"
        data-showing={ed.showing}
        style={{
          flex: metaOpen ? "0 1 400px" : `0 1 ${sizes.right}px`,
          minWidth: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          background: SUNK,
          [start ? "borderRight" : "borderLeft"]: DIVIDER,
          minHeight: 0,
          position: "relative",
        }}
      >
        <div
          style={{
            height: EDITOR_SIZES.tabRow,
            flex: "none",
            display: "flex",
            alignItems: "center",
            padding: "0 14px",
            gap: 8,
            borderBottom: "1px solid rgba(255,255,255,.055)",
            whiteSpace: "nowrap",
          }}
        >
          {metaOpen ? (
            <>
              <span style={{ fontSize: 9.5, letterSpacing: ".12em", color: "#9aa0a8" }}>META</span>
              <span
                data-record-name="1"
                title={sessionId}
                style={{
                  fontSize: 10.5,
                  color: "#62676f",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  minWidth: 0,
                }}
              >
                {snap?.sessionName || sessionId.replace(/^s_/, "").slice(0, 7)}
              </span>
              <span data-record-head="1" style={{ fontSize: 10.5, color: "#62676f", flex: "none" }}>
                · {events} events
              </span>
            </>
          ) : (
            <>
              <span style={{ fontSize: 9.5, letterSpacing: ".12em", color: "#9aa0a8" }}>
                INSPECTOR
              </span>
              {ed.active ? (
                <span
                  data-inspector-file="1"
                  style={{
                    fontSize: 10.5,
                    color: "#62676f",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {ed.active.slice(ed.active.lastIndexOf("/") + 1)}
                </span>
              ) : null}
            </>
          )}
          <span style={{ flex: 1 }} />
          <span
            data-editor-fold="right"
            title={`fold the ${metaOpen ? "meta pane" : "inspector"} (⌥⌘R)`}
            onClick={() => foldColumn("right", true, EditorColumnFoldedCause.RAIL, paneId)}
            style={GLYPH}
          >
            {start ? "◂" : "▸"}
          </span>
        </div>
        {metaOpen ? (
          <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
            <MetaView paneId={paneId} gutter={false} />
          </div>
        ) : (
          <Inspector paneId={paneId} workspace={workspace} />
        )}
      </div>
    );
  // The sill: the input stays; typing a character reopens the history.
  const sill = (
    <div
      data-editor-sill="1"
      onKeyDownCapture={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
        // The sill's box leaves the screen as the panel opens: the character goes into the pane's
        // text (web/surface/input/input_draft.ts) and the caret into the panel's bar, so nothing
        // typed is lost.
        e.preventDefault();
        setText(paneId, paneInput(paneId).text + e.key);
        foldColumn("bottom", false, EditorColumnFoldedCause.KEY, paneId);
        requestAnimationFrame(() => {
          const box = document.querySelector<HTMLTextAreaElement>(
            '[data-editor-area="bottom"] textarea[data-input-bar]',
          );
          if (box) {
            box.focus();
            box.setSelectionRange(box.value.length, box.value.length);
          }
        });
      }}
      style={{
        flex: "none",
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "0 12px",
        borderTop: DIVIDER,
        background: LOOK[look].ground,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <InputBar paneId={paneId} compact />
      </div>
      <span
        data-editor-fold="bottom"
        onClick={() => foldColumn("bottom", false, EditorColumnFoldedCause.RAIL, paneId)}
        style={{ ...GLYPH, fontSize: 10.5 }}
      >
        ▴ history{parked ? <span style={{ color: "#82a5c8" }}> · ◐ parked</span> : null}
      </span>
    </div>
  );
  // The terminal: below the centre, or docked right as a column between the centre and the end
  // column.
  const terminal = (
    <div
      data-editor-area="bottom"
      data-editor-dock={dock}
      style={
        dock === "bottom"
          ? {
              height: sizes.bottom,
              flex: "none",
              display: "flex",
              flexDirection: "column",
              borderTop: DIVIDER,
              background: LOOK[look].ground,
              minHeight: 0,
            }
          : {
              flex: `0 1 ${sizes.side}px`,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              borderLeft: DIVIDER,
              background: LOOK[look].ground,
              minHeight: 0,
            }
      }
    >
      {/* The header's hint, as its tooltip. */}
      <div
        data-editor-terminal-head="1"
        title={ADD_HINT}
        style={{ flex: "none", padding: "6px 16px 2px", display: "flex", ...LABEL }}
      >
        SUBSTRATE TERMINAL
        <span style={{ flex: 1 }} />
        <span
          data-editor-fold="bottom"
          title="fold the terminal (⌘J)"
          onClick={() => foldColumn("bottom", true, EditorColumnFoldedCause.RAIL, paneId)}
          style={GLYPH}
        >
          ▾
        </span>
      </div>
      <div style={{ flex: "none" }}>
        <FindBar view="meta" />
      </div>
      <div
        onClick={() => setFindScope("transcript")}
        style={
          {
            flex: 1,
            overflowY: "auto",
            overflowX: "hidden",
            padding: "2px 16px",
            minWidth: 0,
            minHeight: 0,
            ...transcriptTypeStyle(fontSize, LOOK[look].terminalLineHeight),
            ...transcriptVars(LOOK[look], scheme, terminalType),
          } as React.CSSProperties
        }
      >
        <div data-vm-transcript-mount="editor" data-pane-id={String(paneId)}>
          {/* The reveal's scroll anchor: meta and the editor are never shown together. */}
          <div data-vm-atom-root="editor" data-pane-id={String(paneId)}>
            <TranscriptView paneId={paneId} view="reveal" />
          </div>
        </div>
      </div>
      <div style={{ flex: "none" }}>
        <SessionBarLine paneId={paneId} view="meta" />
      </div>
      <div style={{ flex: "none" }}>
        <BackgroundTaskRows paneId={paneId} view="meta" />
      </div>
      <div style={{ flex: "none", padding: "4px 16px 10px" }}>
        <InputBar paneId={paneId} />
      </div>
    </div>
  );
  const startCol = swapped ? inspectorColumn(true) : filesColumn(true);
  const endCol = swapped ? filesColumn(false) : inspectorColumn(false);
  const startKey: "left" | "right" = swapped ? "right" : "left";
  const endKey: "left" | "right" = swapped ? "left" : "right";
  return (
    <div
      ref={viewRef}
      data-editor-view="1"
      data-pane-id={String(paneId)}
      data-editor-swapped={swapped ? "1" : "0"}
      style={{
        flex: 1,
        display: "flex",
        minHeight: 0,
        minWidth: 0,
        background: LOOK[look].ground,
        position: "relative",
      }}
    >
      <AnchorStrip />
      <EditFollow paneId={paneId} workspace={workspace} />
      {startCol}
      {!folded[startKey] && <Handle column={startKey} across={false} onGrab={grab} />}
      <div
        data-editor-centre-column="1"
        style={{
          flex: "1 1 0",
          display: "flex",
          flexDirection: "column",
          minWidth: EDITOR_SIZES.centreMin,
          minHeight: 0,
          position: "relative",
        }}
      >
        <QuickOpen sessionId={sessionId} paneId={paneId} />
        <Groups paneId={paneId} sessionId={sessionId} ground={LOOK[look].ground} />
        <StatusLine paneId={paneId} />
        {dock === "bottom" && !folded.bottom && <Handle column="bottom" across onGrab={grab} />}
        {folded.bottom ? sill : dock === "bottom" ? terminal : null}
      </div>
      {dock === "right" && !folded.bottom && <Handle column="side" across={false} onGrab={grab} />}
      {dock === "right" && !folded.bottom && terminal}
      {!folded[endKey] && <Handle column={endKey} across={false} onGrab={grab} />}
      {endCol}
    </div>
  );
}

/** The editor's groups, laid out by the pane grid's own rules (editor_groups.ts). Each group takes
 *  the focus on pointerdown, before any click inside it runs, and takes a dragged tab. */
function Groups({
  paneId,
  sessionId,
  ground,
}: {
  paneId: number;
  sessionId: string;
  ground: string;
}): React.ReactElement {
  const layout = groupLayout(paneId);
  const lay = React.useSyncExternalStore(layout.subscribe, layout.getSnapshot, layout.getSnapshot);
  const drop =
    (to: number) =>
    (ev: React.DragEvent): void => {
      const raw = ev.dataTransfer.getData(TAB_TYPE);
      if (!raw) return;
      ev.preventDefault();
      const tab = JSON.parse(raw) as { paneId: number; group: number; rel: string };
      if (tab.paneId === paneId) moveTab(paneId, tab.group, to, tab.rel);
    };
  const over = (ev: React.DragEvent): void => {
    if (!ev.dataTransfer.types.includes(TAB_TYPE)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "move";
  };
  return (
    <div
      data-editor-groups={String(lay.cells.length)}
      style={{
        flex: "1 1 0",
        display: "grid",
        gridTemplateColumns: trackList(lay.grid.colW),
        gridTemplateRows: trackList(lay.grid.rowW),
        gap: 1,
        background: SUNK,
        minHeight: 0,
        minWidth: 0,
      }}
    >
      {lay.cells.map((cell) => (
        <div
          key={cell.id}
          data-editor-group-cell={String(cell.id)}
          onPointerDownCapture={() => focusGroup(paneId, cell.id)}
          onDragOver={over}
          onDrop={drop(cell.id)}
          style={{
            gridColumn: `${cell.col} / span ${cell.cw}`,
            gridRow: `${cell.row} / span ${cell.rh}`,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            minWidth: 0,
            background: ground,
          }}
        >
          <EditorCentre
            paneId={paneId}
            sessionId={sessionId}
            tabRow={EDITOR_SIZES.tabRow}
            group={cell.id}
          />
        </div>
      ))}
    </div>
  );
}
