// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The frame of a column of the editor view: the rail it folds to, the handle that resizes it, the
// height of its tab row, and the colours and text styles its parts share.

import * as React from "react";
import type { EditorSizes } from "./column_sizes";
import { foldColumn, type Column } from "./editor_layout";
import { EditorColumnFoldedCause } from "../vocabulary/signals.gen";

export const SUNK = "#1a1c20";
export const DIVIDER = "1px solid #2d2f33";
export const TAB_ROW = 26;
export const LABEL: React.CSSProperties = {
  fontSize: 10,
  letterSpacing: ".08em",
  color: "#62676f",
  whiteSpace: "nowrap",
};
export const GLYPH: React.CSSProperties = {
  color: "#62676f",
  fontSize: 10,
  cursor: "pointer",
  padding: "0 4px",
  flex: "none",
};
const RAIL = 26;

export function Rail({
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
          height: TAB_ROW,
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

export function Handle({
  column,
  across,
  onGrab,
}: {
  column: keyof EditorSizes;
  across: boolean;
  onGrab: (column: keyof EditorSizes, event: React.PointerEvent) => void;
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
        onPointerDown={(event) => onGrab(column, event)}
        style={
          across
            ? { position: "absolute", left: 0, right: 0, top: -3, height: 6, cursor: "row-resize" }
            : { position: "absolute", top: 0, bottom: 0, left: -3, width: 6, cursor: "col-resize" }
        }
      />
    </div>
  );
}
