// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The line under the search's boxes: how much was found or why the search was refused, the undo of
// the last replace, and the switch that shows the files to include and exclude.

import * as React from "react";
import type { EditorState } from "./editor_pane_state";
import { DIM, FAINT, TEXT, glyph } from "./search_look";
import type { SearchResult } from "./search_rows";
import type { Replaced } from "./use_search_replace";

const counted = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

function countsOf(result: SearchResult): string {
  const names = result.names.length;
  const files = result.files.length;
  return [
    names ? counted(names, "name", "names") : "",
    files
      ? `${counted(result.matches, "match", "matches")} in ${counted(files, "file", "files")}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function summaryOf(result: SearchResult | null, error: string | null): string {
  if (error) return error;
  if (!result) return "";
  const counts = countsOf(result);
  if (!counts) return "no matches";
  return result.truncated ? `${counts} (the first only)` : counts;
}

export function SearchSummary({
  result,
  error,
  fields,
  done,
  busy,
  onUndo,
  onDetails,
}: {
  result: SearchResult | null;
  error: string | null;
  fields: EditorState["search"];
  done: Replaced | null;
  busy: boolean;
  onUndo: () => void;
  onDetails: () => void;
}): React.ReactElement {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 6,
        padding: "0 12px 6px",
        fontSize: 10,
      }}
    >
      <span
        data-search-summary="1"
        style={{
          flex: 1,
          minWidth: 0,
          color: error ? "#c88282" : DIM,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {summaryOf(result, error)}
      </span>
      {done && (
        <span
          data-search-undo="1"
          title={`undo the last replace: ${done.count} in ${counted(done.files.length, "file", "files")}`}
          onClick={onUndo}
          style={{ ...glyph(), color: busy ? FAINT : TEXT }}
        >
          undo
        </span>
      )}
      <span
        data-search-details="1"
        data-on={fields.details ? "1" : "0"}
        title="files to include and exclude"
        onClick={onDetails}
        style={{
          ...glyph(),
          color: fields.details || fields.include || fields.exclude ? TEXT : DIM,
        }}
      >
        …
      </span>
    </div>
  );
}
