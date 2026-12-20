// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor view: ⌘⇧E shows it over the whole window on the focused pane's session. Four areas:
// the left column (the files tree, search, open files and activity), the centre (the editor groups
// and the status line), the right column (the inspector, or the meta pane) and, under the centre
// only, the substrate terminal: the pane's transcript, activity line and input bar (the prompt is
// in every view). Columns resize, fold to rails (the terminal to a sill), the terminal docks right,
// the sides swap, and focus folds everything but the prompt.

import * as React from "react";
import { LOOK } from "../surface/appearance/look";
import { LeftColumn } from "./LeftColumn";
import { QuickOpen } from "./QuickOpen";
import { EditorCentre } from "./EditorCentre";
import { EditFollow } from "./EditFollow";
import { Handle, Rail, SUNK, TAB_ROW } from "./EditorColumn";
import { EditorSill, EditorTerminal } from "./EditorTerminal";
import { moveTab, TAB_TYPE } from "./tabs";
import { StatusLine } from "./StatusLine";
import { trackList } from "../surface/tiling";
import { AnchorStrip } from "./AnchorStrip";
import { RightColumn } from "./RightColumn";
import { editorFor, showEditorFor } from "./editor_pane_state";
import { focusGroup, groupLayout } from "./editor_groups";
import { settings } from "../surface/viewer_settings";
import { CENTRE_MIN } from "./column_sizes";
import { useColumnSizes } from "./use_column_sizes";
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
  const inspectorColumn = (start: boolean) =>
    folded.right ? (
      <Rail
        column="right"
        label={ed.showing === "meta" ? "META" : "INSPECTOR"}
        start={start}
        paneId={paneId}
      />
    ) : (
      <RightColumn
        paneId={paneId}
        sessionId={sessionId}
        sessionName={snap?.sessionName ?? null}
        eventCount={snap?.envelopeCount ?? 0}
        workspace={workspace}
        showing={ed.showing}
        file={ed.active}
        width={sizes.right}
        start={start}
      />
    );
  const terminal = (
    <EditorTerminal
      paneId={paneId}
      fontSize={fontSize}
      dock={dock}
      size={dock === "bottom" ? sizes.bottom : sizes.side}
      look={look}
      scheme={scheme}
      terminalType={terminalType}
    />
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
        {folded.bottom ? (
          <EditorSill paneId={paneId} look={look} parked={parked} />
        ) : dock === "bottom" ? (
          terminal
        ) : null}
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
