// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's groups on their grid: each cell holds one centre, takes the focus when it is pressed
// and takes a tab dropped on it.

import * as React from "react";
import { EditorCentre } from "./EditorCentre";
import { SUNK, TAB_ROW } from "./EditorColumn";
import { focusGroup, groupLayout } from "./editor_groups";
import { moveTab, TAB_TYPE } from "./tabs";
import { trackList } from "../surface/tiling";

function allowTab(event: React.DragEvent): void {
  if (!event.dataTransfer.types.includes(TAB_TYPE)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
}

function dropTab(event: React.DragEvent, paneId: number, group: number): void {
  const raw = event.dataTransfer.getData(TAB_TYPE);
  if (!raw) return;
  event.preventDefault();
  const tab = JSON.parse(raw) as { paneId: number; group: number; rel: string };
  if (tab.paneId === paneId) moveTab(paneId, tab.group, group, tab.rel);
}

export function EditorGroups({
  paneId,
  sessionId,
  ground,
}: {
  paneId: number;
  sessionId: string;
  ground: string;
}): React.ReactElement {
  const layout = groupLayout(paneId);
  const { cells, grid } = React.useSyncExternalStore(
    layout.subscribe,
    layout.getSnapshot,
    layout.getSnapshot,
  );
  return (
    <div
      data-editor-groups={String(cells.length)}
      style={{
        flex: "1 1 0",
        display: "grid",
        gridTemplateColumns: trackList(grid.colW),
        gridTemplateRows: trackList(grid.rowW),
        gap: 1,
        background: SUNK,
        minHeight: 0,
        minWidth: 0,
      }}
    >
      {cells.map((cell) => (
        <div
          key={cell.id}
          data-editor-group-cell={String(cell.id)}
          onPointerDownCapture={() => focusGroup(paneId, cell.id)}
          onDragOver={allowTab}
          onDrop={(event) => dropTab(event, paneId, cell.id)}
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
