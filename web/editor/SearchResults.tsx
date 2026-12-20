// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the workspace search found, as rows: the names of files and folders first, then each file
// with its count and a row for each match, lit where the server says.

import * as React from "react";
import { BRIGHT, DIM, FAINT, TEXT, glyph } from "./search_look";
import {
  nameParts,
  type SearchFile,
  type SearchName,
  type SearchResult,
  type SearchRow,
} from "./search_rows";
import type { ReplaceTarget } from "./use_search_replace";
import { openMenu } from "../surface/context_menu";
import {
  addItem,
  dragChip,
  fileChip,
  folderChip,
  lineChip,
} from "../surface/input/attachment_chips";
import type { Chip } from "../surface/input/input_draft";
import { ContextMenuOpenedSource } from "../vocabulary/signals.gen";

const SELECT = "#2e3138";
const LIT: React.CSSProperties = {
  color: BRIGHT,
  background: "rgba(130,165,200,.25)",
  borderRadius: 2,
};
const FOLDER: React.CSSProperties = {
  color: FAINT,
  fontSize: 10,
  overflow: "hidden",
  textOverflow: "ellipsis",
  minWidth: 0,
};

const openChipMenu = (event: React.MouseEvent, chip: Chip, paneId: number): void =>
  openMenu(event, ContextMenuOpenedSource.SEARCH, [addItem(paneId, chip)], paneId);

function litText(text: string, spans: [number, number][]): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let from = 0;
  spans.forEach(([start, end], index) => {
    if (start > from) parts.push(text.slice(from, start));
    parts.push(
      <span key={index} style={LIT}>
        {text.slice(start, end)}
      </span>,
    );
    from = end;
  });
  parts.push(text.slice(from));
  return parts;
}

function NameRow({
  paneId,
  found,
  current,
  onPick,
}: {
  paneId: number;
  found: SearchName;
  current: boolean;
  onPick: () => void;
}): React.ReactElement {
  const { name, nameLit, dir, dirLit } = nameParts(found);
  const isFolder = found.kind === "dir";
  const chip = isFolder ? folderChip(found.path) : fileChip(found.path);
  return (
    <div
      data-search-name={found.path}
      data-kind={found.kind}
      data-at={current ? "1" : "0"}
      onClick={onPick}
      onContextMenu={(event) => openChipMenu(event, chip, paneId)}
      draggable
      onDragStart={(event) => dragChip(event, chip)}
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 6,
        padding: "2px 10px",
        cursor: "pointer",
        fontSize: 11,
        whiteSpace: "nowrap",
        minWidth: 0,
        background: current ? SELECT : undefined,
      }}
    >
      <span style={{ color: TEXT, flex: "none" }}>
        {litText(name, nameLit)}
        {isFolder ? "/" : ""}
      </span>
      <span style={FOLDER}>{litText(dir, dirLit)}</span>
    </div>
  );
}

function ReplaceKey({
  title,
  scope,
  target,
  onReplace,
}: {
  title: string;
  scope: "file" | "one";
  target: string;
  onReplace: () => void;
}): React.ReactElement {
  return (
    <span
      className="hover-search-act"
      {...{ [`data-search-replace-${scope}`]: target }}
      title={title}
      onClick={(event) => {
        event.stopPropagation();
        onReplace();
      }}
      style={glyph()}
    >
      ↵
    </span>
  );
}

function FileRow({
  paneId,
  file,
  open,
  replacing,
  onFold,
  onReplace,
}: {
  paneId: number;
  file: SearchFile;
  open: boolean;
  replacing: boolean;
  onFold: () => void;
  onReplace: () => void;
}): React.ReactElement {
  const slash = file.path.lastIndexOf("/");
  const count = file.lines.reduce((total, line) => total + line.ranges.length, 0);
  return (
    <div
      className="hover-search-row"
      onClick={onFold}
      onContextMenu={(event) => openChipMenu(event, fileChip(file.path), paneId)}
      draggable
      onDragStart={(event) => dragChip(event, fileChip(file.path))}
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 6,
        padding: "2px 10px",
        cursor: "pointer",
        fontSize: 11,
        color: TEXT,
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ color: DIM, fontSize: 9, width: 8, flex: "none" }}>{open ? "▾" : "▸"}</span>
      <span style={{ flex: "none" }}>{file.path.slice(slash + 1)}</span>
      <span style={FOLDER}>{slash > 0 ? file.path.slice(0, slash) : ""}</span>
      <span style={{ marginLeft: "auto", display: "flex", gap: 6, flex: "none" }}>
        {replacing && (
          <ReplaceKey
            title="replace in this file"
            scope="file"
            target={file.path}
            onReplace={onReplace}
          />
        )}
        <span data-search-count={file.path} style={{ color: DIM, fontSize: 10 }}>
          {count}
        </span>
      </span>
    </div>
  );
}

const matchKey = (row: SearchRow): string => `${row.path}:${row.line}:${row.index}`;

function MatchRow({
  paneId,
  row,
  current,
  replacing,
  onPick,
  onReplace,
}: {
  paneId: number;
  row: SearchRow;
  current: boolean;
  replacing: boolean;
  onPick: () => void;
  onReplace: () => void;
}): React.ReactElement {
  const chip = lineChip(row.path, row.line);
  return (
    <div
      data-search-line={`${row.path}:${row.line}`}
      data-search-match={matchKey(row)}
      data-at={current ? "1" : "0"}
      className="hover-search-row"
      onClick={onPick}
      onContextMenu={(event) => openChipMenu(event, chip, paneId)}
      draggable
      onDragStart={(event) => dragChip(event, chip)}
      style={{
        display: "flex",
        gap: 6,
        padding: "1.5px 10px 1.5px 22px",
        cursor: "pointer",
        fontSize: 10.5,
        whiteSpace: "nowrap",
        overflow: "hidden",
        background: current ? SELECT : undefined,
      }}
    >
      <span style={{ color: FAINT, width: 18, textAlign: "right", flex: "none" }}>{row.line}</span>
      <span
        style={{
          color: DIM,
          overflow: "hidden",
          textOverflow: "ellipsis",
          minWidth: 0,
          flex: 1,
        }}
      >
        {row.text.slice(0, row.from)}
        <span style={LIT}>{row.text.slice(row.from, row.to)}</span>
        {row.text.slice(row.to)}
      </span>
      {replacing && (
        <ReplaceKey
          title="replace this match"
          scope="one"
          target={matchKey(row)}
          onReplace={onReplace}
        />
      )}
    </div>
  );
}

export function SearchResults({
  paneId,
  result,
  rows,
  at,
  shut,
  replacing,
  onName,
  onFold,
  onRow,
  onReplace,
}: {
  paneId: number;
  result: SearchResult;
  rows: readonly SearchRow[];
  at: number;
  shut: ReadonlySet<string>;
  replacing: boolean;
  onName: (index: number) => void;
  onFold: (path: string) => void;
  onRow: (index: number) => void;
  onReplace: (target: ReplaceTarget) => void;
}): React.ReactElement {
  const { names, files } = result;
  return (
    <>
      {names.map((found, index) => (
        <NameRow
          key={`${found.kind}:${found.path}`}
          paneId={paneId}
          found={found}
          current={index === at}
          onPick={() => onName(index)}
        />
      ))}
      {names.length > 0 && rows.length > 0 && <div style={{ height: 6 }} />}
      {files.map((file) => {
        const open = !shut.has(file.path);
        return (
          <div key={file.path} data-search-file={file.path}>
            <FileRow
              paneId={paneId}
              file={file}
              open={open}
              replacing={replacing}
              onFold={() => onFold(file.path)}
              onReplace={() => onReplace({ path: file.path })}
            />
            {open &&
              rows.map((row, index) =>
                row.path === file.path ? (
                  <MatchRow
                    key={matchKey(row)}
                    paneId={paneId}
                    row={row}
                    current={names.length + index === at}
                    replacing={replacing}
                    onPick={() => onRow(index)}
                    onReplace={() =>
                      onReplace({ path: row.path, line: row.line, index: row.index })
                    }
                  />
                ) : null,
              )}
          </div>
        );
      })}
    </>
  );
}
