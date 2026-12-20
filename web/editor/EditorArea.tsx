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
import { LeftColumn } from "./LeftColumn";
import { QuickOpen } from "./QuickOpen";
import { EditorCentre } from "./EditorCentre";
import { EditFollow } from "./EditFollow";
import { DIVIDER, GLYPH, Handle, LABEL, Rail, SUNK, TAB_ROW } from "./EditorColumn";
import { foldColumn } from "./editor_layout";
import { moveTab, TAB_TYPE } from "./tabs";
import { StatusLine } from "./StatusLine";
import { trackList } from "../surface/tiling";
import { AnchorStrip } from "./AnchorStrip";
import { Inspector } from "./Inspector";
import { MetaView } from "../views/MetaView";
import { ADD_HINT } from "../surface/control_notes";
import { editorFor, showEditorFor } from "./editor_pane_state";
import { focusGroup, groupLayout } from "./editor_groups";
import { settings } from "../surface/viewer_settings";
import { CENTRE_MIN } from "./column_sizes";
import { useColumnSizes } from "./use_column_sizes";
import { EditorColumnFoldedCause } from "../vocabulary/signals.gen";
import { shell } from "../app/state/shell";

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
  const ed = React.useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const { look, scheme, terminalType } = React.useSyncExternalStore(
    settings.subscribe,
    settings.getSnapshot,
    settings.getSnapshot,
  );
  const { folded, dock, swapped } = ed;
  const { sizes, view, grab } = useColumnSizes(paneId, dock, swapped);
  const snap = React.useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
    .snapshots[paneId];
  const parked = !!snap?.parkReason;

  const filesColumn = (start: boolean) =>
    folded.left ? (
      <Rail column="left" label={ed.leftTab.toUpperCase()} start={start} paneId={paneId} />
    ) : (
      <LeftColumn
        paneId={paneId}
        sessionId={sessionId}
        workspace={workspace}
        shape={shape}
        tab={ed.leftTab}
        width={sizes.left}
        start={start}
      />
    );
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
            height: TAB_ROW,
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
  const sill = (
    <div
      data-editor-sill="1"
      onKeyDownCapture={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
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
      ref={view}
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
          minWidth: CENTRE_MIN,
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
          <EditorCentre paneId={paneId} sessionId={sessionId} tabRow={TAB_ROW} group={cell.id} />
        </div>
      ))}
    </div>
  );
}
