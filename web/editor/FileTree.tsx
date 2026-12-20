// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's files tree: the session's workspace one folder at a time, with a dot on each change
// and a mark on each file an edit is on its way to. ⌥⌘F opens a find by name above the rows, which
// either shows only the matches and the folders above them or lights the matches where they stand.
// The counts drawn go to the pane's store for EDITOR_DRAWN.

import * as React from "react";
import { editorFor } from "./editor_pane_state";
import { openFile } from "./tabs";
import { TreeFindBar } from "./TreeFindBar";
import { filterRows, matchesBelow, nameHits } from "./tree_find";
import { foldersAbove, listedRows, type Row } from "./tree_rows";
import { TreeRow, type ChangeDot } from "./TreeRow";
import { useTreeFind } from "./use_tree_find";
import { useTreeListings } from "./use_tree_listings";

export function FileTree({
  sessionId,
  paneId,
}: {
  sessionId: string;
  paneId: number;
}): React.ReactElement {
  const editor = editorFor(paneId);
  const [open, setOpen] = React.useState<Record<string, boolean>>({});
  const treeRoot = React.useRef<HTMLDivElement>(null);
  const findFocus = React.useSyncExternalStore(
    editor.subscribe,
    () => editor.getSnapshot().treeFindFocus,
    () => editor.getSnapshot().treeFindFocus,
  );

  const { listings, changed, changedDirs, read } = useTreeListings(sessionId);

  const {
    find,
    setFind,
    found,
    matches,
    at,
    setAt,
    box: findBox,
    close,
  } = useTreeFind(sessionId, paneId, findFocus);
  const filtering = find.on && !!found && find.filter;

  const rows: Row[] = filtering
    ? filterRows(found.files, found.folders)
    : listedRows(listings, open);
  const order = filtering ? rows.filter((r) => matches.includes(r.rel)).map((r) => r.rel) : matches;
  const drawn = rows.filter((r) => r.kind !== "error").length;
  const dotOf = (row: Row): ChangeDot | null => {
    if (row.kind === "dir") return changedDirs.has(row.rel) ? "dir" : null;
    return row.kind !== "error" && changed.has(row.rel) ? "1" : null;
  };
  const dots = rows.filter((row) => dotOf(row) === "1").length;

  React.useEffect(() => {
    editor.set({ treeRows: drawn, modifiedDots: dots });
  }, [drawn, dots]);
  React.useEffect(() => () => editor.set({ treeRows: 0, modifiedDots: 0 }), []);

  const toggle = (rel: string) => {
    const now = !open[rel];
    setOpen((was) => ({ ...was, [rel]: now }));
    if (now) read(rel);
  };
  const reveal = (rel: string, isDir: boolean) => {
    const dirs = [...foldersAbove(rel), ...(isDir ? [rel] : [])];
    setOpen((was) => ({ ...was, ...Object.fromEntries(dirs.map((d) => [d, true])) }));
    for (const d of dirs) read(d);
  };
  const revealAsk = React.useSyncExternalStore(
    editor.subscribe,
    () => editor.getSnapshot().reveal,
    () => editor.getSnapshot().reveal,
  );
  React.useEffect(() => {
    if (!revealAsk) return;
    reveal(revealAsk.path, true);
    requestAnimationFrame(() =>
      treeRoot.current
        ?.querySelector(`[data-tree-row="${CSS.escape(revealAsk.path)}"]`)
        ?.scrollIntoView({ block: "nearest" }),
    );
  }, [revealAsk?.n]);
  const closeFind = () => {
    close();
    treeRoot.current?.focus();
  };
  const choose = (rel: string) => {
    const isDir = !!found?.folders.includes(rel);
    if (isDir) {
      reveal(rel, true);
      closeFind();
      return;
    }
    if (filtering) reveal(rel, false);
    openFile(rel, paneId);
  };
  const step = (by: number) => {
    if (!order.length) return;
    const next = ((at < 0 ? (by > 0 ? -1 : 0) : at) + by + order.length) % order.length;
    setAt(next);
    if (!filtering) reveal(order[next], false);
    requestAnimationFrame(() =>
      treeRoot.current
        ?.querySelector(`[data-tree-row="${CSS.escape(order[next])}"]`)
        ?.scrollIntoView({ block: "nearest" }),
    );
  };
  const findKeys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeFind();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      step(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter" && at >= 0 && order[at]) {
      e.preventDefault();
      choose(order[at]);
    }
  };
  const hitsIn = (name: string) =>
    find.on && find.query ? nameHits(name, find.query, find.fuzzy) : null;
  const matchCountOf = (row: Row): number =>
    find.on && !filtering && row.kind === "dir" && !row.open ? matchesBelow(row.rel, matches) : 0;
  const pick = (row: Row) => {
    if (filtering) choose(row.rel);
    else if (row.kind === "dir") toggle(row.rel);
    else openFile(row.rel, paneId);
  };

  const following = new Set(
    React.useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot).follow.map(
      (f) => f.path,
    ),
  );
  return (
    <div
      ref={treeRoot}
      tabIndex={0}
      data-editor-tree-rows={String(drawn)}
      data-tree-find={find.on ? (find.filter ? "filter" : "highlight") : undefined}
      style={{ paddingTop: 6, outline: "none" }}
    >
      {find.on && (
        <TreeFindBar
          find={find}
          setFind={setFind}
          found={found}
          box={findBox}
          onKeys={findKeys}
          onClose={closeFind}
        />
      )}
      {rows.map((row) => (
        <TreeRow
          key={row.rel + (row.kind === "error" ? "#error" : "")}
          paneId={paneId}
          row={row}
          hits={hitsIn(row.name)}
          current={at >= 0 && order[at] === row.rel}
          active={row.rel === editor.getSnapshot().active}
          followed={following.has(row.rel)}
          matchCount={matchCountOf(row)}
          dot={dotOf(row)}
          onPick={() => pick(row)}
        />
      ))}
    </div>
  );
}
