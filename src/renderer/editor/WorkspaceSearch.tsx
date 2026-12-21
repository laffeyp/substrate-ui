// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The left column's search of the session's workspace: the boxes, the line that sums up what was
// found, and the results, with the keys that step through them. A match opens its file at its
// line, a name its file or, in the files tree, its folder. ⌘⇧F opens it.

import * as React from "react";
import { editorFor } from "./editor_pane_state";
import { SearchFields } from "./SearchFields";
import { SearchResults } from "./SearchResults";
import { SearchSummary } from "./SearchSummary";
import { searchRows, type SearchName } from "./search_rows";
import { useSearchReplace } from "./use_search_replace";
import { useWorkspaceSearch } from "./use_workspace_search";
import { EditorColumnFoldedCause, EditorFileOpenedHow } from "../vocabulary/signals.gen";
import { find } from "./focused_group";
import { openFile } from "./tabs";
import { foldColumn } from "./editor_layout";

export function openSearch(paneId: number): void {
  const editor = editorFor(paneId);
  if (editor.getSnapshot().folded.left)
    foldColumn("left", false, EditorColumnFoldedCause.KEY, paneId);
  editor.set({ leftTab: "search", searchFocus: editor.getSnapshot().searchFocus + 1 });
}

export function SearchTab({
  sessionId,
  paneId,
}: {
  sessionId: string;
  paneId: number;
}): React.ReactElement {
  const editor = editorFor(paneId);
  const st = React.useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const spec = st.search;
  const { result, error, at, setAt, run } = useWorkspaceSearch(sessionId, paneId, spec);
  const { busy, done, replace, undoReplace } = useSearchReplace(sessionId, paneId, !!result, run);
  const [shut, setShut] = React.useState<Set<string>>(new Set());
  const queryBox = React.useRef<HTMLInputElement>(null);
  const set = (patch: Partial<typeof spec>) =>
    editor.set({ search: { ...editor.getSnapshot().search, ...patch } });

  React.useEffect(() => {
    if (!st.searchFocus) return;
    requestAnimationFrame(() => {
      queryBox.current?.focus();
      queryBox.current?.select();
    });
  }, [st.searchFocus]);

  const rows = React.useMemo(() => (result ? searchRows(result) : []), [result]);
  const names: SearchName[] = result?.names ?? [];
  const go = (i: number) => {
    const row = rows[i];
    if (!row) return;
    setAt(names.length + i);
    openFile(row.path, paneId, EditorFileOpenedHow.SEARCH, row.line);
    if (shut.has(row.path)) setShut(new Set([...shut].filter((p) => p !== row.path)));
  };
  const goName = (k: number) => {
    const n = names[k];
    if (!n) return;
    setAt(k);
    if (n.kind === "dir") {
      editor.set({
        leftTab: "files",
        reveal: { path: n.path, n: (editor.getSnapshot().reveal?.n ?? 0) + 1 },
      });
      return;
    }
    editor.set({ focusOnOpen: n.path });
    openFile(n.path, paneId, EditorFileOpenedHow.SEARCH);
    requestAnimationFrame(() => {
      const s = editor.getSnapshot();
      if (s.active === n.path && s.file?.path === n.path && s.focusOnOpen === n.path) {
        editor.set({ focusOnOpen: null });
        find.focusCode();
      }
    });
  };
  const fold = (path: string) => {
    const next = new Set(shut);
    if (!next.delete(path)) next.add(path);
    setShut(next);
  };
  const total = names.length + rows.length;
  const next = () => {
    if (!total) return;
    const k = (at + 1) % total;
    if (k < names.length) goName(k);
    else go(k - names.length);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.metaKey && e.shiftKey) void replace();
    else if (!e.metaKey && !e.ctrlKey && !e.altKey) next();
  };

  return (
    <div
      data-editor-search="1"
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        minWidth: 0,
        flex: 1,
        paddingTop: 6,
      }}
    >
      <SearchFields
        fields={spec}
        busy={busy}
        queryBox={queryBox}
        onChange={set}
        onKeys={keys}
        onNext={next}
        onReplaceAll={() => void replace()}
      />
      <SearchSummary
        result={result}
        error={error}
        fields={spec}
        done={done}
        busy={busy}
        onUndo={() => void undoReplace()}
        onDetails={() => set({ details: !spec.details })}
      />
      <div data-search-results="1" style={{ flex: 1, overflow: "auto", minHeight: 0 }}>
        {result && (
          <SearchResults
            paneId={paneId}
            result={result}
            rows={rows}
            at={at}
            shut={shut}
            replacing={!!spec.replace}
            onName={goName}
            onFold={fold}
            onRow={go}
            onReplace={(target) => void replace(target)}
          />
        )}
      </div>
    </div>
  );
}
