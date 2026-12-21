// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The bar of the files tree's find: the name asked for, the fuzzy and filter switches and the
// close, with a line under it when nothing was found or the list was cut.

import * as React from "react";
import type { Found, TreeFind } from "./use_tree_find";

const NOTE: React.CSSProperties = { padding: "0 12px 4px", fontSize: 10, color: "#62676f" };

const controlStyle = (lit: boolean): React.CSSProperties => ({
  cursor: "pointer",
  color: lit ? "#e2e5e9" : "#62676f",
  userSelect: "none",
  fontSize: 10,
  flex: "none",
});

export function TreeFindBar({
  find,
  setFind,
  found,
  box,
  onKeys,
  onClose,
}: {
  find: TreeFind;
  setFind: React.Dispatch<React.SetStateAction<TreeFind>>;
  found: Found | null;
  box: React.RefObject<HTMLInputElement>;
  onKeys: (event: React.KeyboardEvent) => void;
  onClose: () => void;
}): React.ReactElement {
  return (
    <>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          margin: "0 8px 4px",
          padding: "3px 7px",
          borderRadius: 4,
          background: "#212327",
          fontSize: 11,
        }}
      >
        <input
          ref={box}
          data-tree-find-input="1"
          value={find.query}
          placeholder="find in the tree"
          spellCheck={false}
          onChange={(event) => setFind((was) => ({ ...was, query: event.target.value }))}
          onKeyDown={onKeys}
          style={{
            flex: 1,
            minWidth: 0,
            background: "transparent",
            border: "none",
            outline: "none",
            color: "#e2e5e9",
            font: "inherit",
            fontSize: 11,
            padding: 0,
          }}
        />
        <span
          data-tree-find-toggle="fuzzy"
          data-on={find.fuzzy ? "1" : "0"}
          title="fuzzy match"
          onClick={() => setFind((was) => ({ ...was, fuzzy: !was.fuzzy }))}
          style={controlStyle(find.fuzzy)}
        >
          fuzzy
        </span>
        <span
          data-tree-find-toggle="filter"
          data-on={find.filter ? "1" : "0"}
          title="filter the tree to the matches (else highlight them)"
          onClick={() => setFind((was) => ({ ...was, filter: !was.filter }))}
          style={controlStyle(find.filter)}
        >
          filter
        </span>
        <span
          data-tree-find-close="1"
          title="close (Escape)"
          onClick={onClose}
          style={controlStyle(false)}
        >
          ×
        </span>
      </div>
      {found && !found.files.length && !found.folders.length && (
        <div data-tree-find-none="1" style={NOTE}>
          no matches
        </div>
      )}
      {found?.truncated && (
        <div data-tree-find-cut="1" style={NOTE}>
          the first {found.files.length} files only
        </div>
      )}
    </>
  );
}
