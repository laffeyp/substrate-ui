// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One row of the files tree: its name with the found letters lit, the count of matches below a
// closed folder, and a dot for a change. A file or a folder drags as a chip, and goes to the
// message by ⌥-click or right-click.

import * as React from "react";
import type { Row } from "./tree_rows";
import { openMenu } from "../surface/context_menu";
import {
  addFrom,
  addItem,
  dragChip,
  fileChip,
  folderChip,
} from "../surface/input/attachment_chips";
import type { Chip } from "../surface/input/input_draft";
import { ContextMenuOpenedSource, EditorChipAddedHow } from "../vocabulary/signals.gen";

export type ChangeDot = "dir" | "1";

const HEIGHT = 16;
const INDENT = 14;
const LEFT = 12;

function chipOf(row: Row): Chip | null {
  if (row.kind === "dir") return folderChip(row.rel);
  return row.kind === "file" ? fileChip(row.rel) : null;
}

function inkOf(row: Row, followed: boolean): string {
  if (row.kind === "error") return "#c26058";
  if (followed) return "#82a5c8";
  return row.kind === "dir" ? "#b9bec5" : "#9aa0a8";
}

const rowStyle = (row: Row, followed: boolean, lit: boolean): React.CSSProperties => ({
  height: HEIGHT,
  lineHeight: `${HEIGHT}px`,
  fontSize: 12,
  paddingLeft: LEFT + INDENT * row.depth,
  paddingRight: 8,
  whiteSpace: "nowrap",
  overflow: "hidden",
  display: "flex",
  alignItems: "center",
  color: inkOf(row, followed),
  cursor: row.kind === "error" ? "default" : "pointer",
  background: lit ? "#2e3138" : undefined,
});

function LitText({ text, hits }: { text: string; hits: number[] | null }): React.ReactElement {
  if (!hits) return <>{text}</>;
  return (
    <>
      {Array.from(text).map((letter, index) =>
        hits.includes(index) ? (
          <span key={index} style={{ color: "#e2e5e9", background: "rgba(130,165,200,.25)" }}>
            {letter}
          </span>
        ) : (
          letter
        ),
      )}
    </>
  );
}

function Name({ row, hits }: { row: Row; hits: number[] | null }): React.ReactElement {
  return (
    <span
      data-tree-name="1"
      style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "pre" }}
    >
      {row.kind === "dir" ? (
        <>
          {row.open ? "▾" : "▸"} <LitText text={row.name} hits={hits} />/
        </>
      ) : (
        <LitText text={row.name} hits={hits} />
      )}
    </span>
  );
}

function Marks({
  rel,
  matchCount,
  dot,
}: {
  rel: string;
  matchCount: number;
  dot: ChangeDot | null;
}): React.ReactElement {
  return (
    <>
      {matchCount > 0 && (
        <span
          data-tree-badge={rel}
          title={`folder holds ${matchCount} matches`}
          style={{
            flex: "none",
            marginLeft: 6,
            padding: "0 4px",
            borderRadius: 6,
            background: "#2e3138",
            color: "#9aa0a8",
            fontSize: 9.5,
          }}
        >
          {matchCount}
        </span>
      )}
      {dot && (
        <span
          data-tree-dot={dot}
          style={{
            flex: "none",
            display: "inline-block",
            width: 5,
            height: 5,
            borderRadius: "50%",
            background: "#82a5c8",
            marginLeft: 6,
            verticalAlign: "middle",
          }}
        />
      )}
    </>
  );
}

export function TreeRow({
  paneId,
  row,
  hits,
  current,
  active,
  followed,
  matchCount,
  dot,
  onPick,
}: {
  paneId: number;
  row: Row;
  hits: number[] | null;
  current: boolean;
  active: boolean;
  followed: boolean;
  matchCount: number;
  dot: ChangeDot | null;
  onPick: () => void;
}): React.ReactElement {
  const chip = chipOf(row);
  const isError = row.kind === "error";
  const pick = (event: React.MouseEvent) => {
    if (event.altKey && chip) addFrom(paneId, chip, EditorChipAddedHow.ALT_CLICK);
    else onPick();
  };
  return (
    <div
      data-tree-row={isError ? undefined : row.rel}
      data-tree-kind={row.kind}
      data-tree-depth={String(row.depth)}
      onClick={isError ? undefined : pick}
      onContextMenu={
        chip
          ? (event) =>
              openMenu(event, ContextMenuOpenedSource.TREE, [addItem(paneId, chip)], paneId)
          : undefined
      }
      draggable={chip !== null}
      onDragStart={chip ? (event) => dragChip(event, chip) : undefined}
      data-tree-at={current ? "1" : undefined}
      data-tree-active={active ? "1" : "0"}
      data-follow-mark={followed ? "1" : undefined}
      title={row.rel}
      style={rowStyle(row, followed, current || active)}
    >
      <Name row={row} hits={hits} />
      <Marks rel={row.rel} matchCount={matchCount} dot={dot} />
    </div>
  );
}
