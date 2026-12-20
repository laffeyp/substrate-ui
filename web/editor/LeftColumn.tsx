// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's left column when it is not folded: its tab row, the files tree, the search, the open
// files or the session's activity, and the line at its foot.

import * as React from "react";
import { DIVIDER, GLYPH, SUNK, TAB_ROW } from "./EditorColumn";
import { FileTree } from "./FileTree";
import { ActivityTab, OpenTab } from "./OpenAndActivityTabs";
import { SearchTab } from "./WorkspaceSearch";
import { foldColumn } from "./editor_layout";
import { editorFor, type EditorState } from "./editor_pane_state";
import { EditorColumnFoldedCause } from "../vocabulary/signals.gen";

type LeftTab = EditorState["leftTab"];

const SELECT = "#2e3138";
const TABS: readonly { tab: LeftTab; title?: string }[] = [
  { tab: "files" },
  { tab: "search", title: "search the workspace (⌘⇧F)" },
  { tab: "open", title: "the files open in the editor" },
  { tab: "activity", title: "every file the session touched, newest first" },
];
const FOOT: React.CSSProperties = {
  flex: "none",
  padding: "6px 12px 8px",
  borderTop: DIVIDER,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const tabStyle = (lit: boolean): React.CSSProperties => ({
  padding: "1px 5px",
  borderRadius: 4,
  fontSize: 10.5,
  whiteSpace: "nowrap",
  cursor: "pointer",
  ...(lit ? { background: SELECT, color: "#d7dade" } : { color: "#62676f" }),
});

function workspaceFoot(path: string | null, shape: string | null): string {
  const where = (path || "").replace(/^\/Users\/[^/]+/, "~");
  return [where, shape].filter(Boolean).join(" · ");
}

function TabRow({
  paneId,
  shown,
  start,
}: {
  paneId: number;
  shown: LeftTab;
  start: boolean;
}): React.ReactElement {
  const editor = editorFor(paneId);
  return (
    <div
      style={{
        height: TAB_ROW,
        flex: "none",
        display: "flex",
        alignItems: "center",
        padding: "0 6px",
        gap: 0,
        borderBottom: "1px solid rgba(255,255,255,.055)",
        whiteSpace: "nowrap",
        minWidth: 0,
      }}
    >
      {TABS.map(({ tab, title }) => (
        <span
          key={tab}
          data-editor-left-tab={tab}
          data-on={tab === shown ? "1" : "0"}
          title={title}
          onClick={() => editor.set({ leftTab: tab })}
          style={tabStyle(tab === shown)}
        >
          {tab}
        </span>
      ))}
      <span style={{ flex: 1 }} />
      <span
        data-editor-fold="left"
        title={`fold the ${shown} (⌥⌘L)`}
        onClick={() => foldColumn("left", true, EditorColumnFoldedCause.RAIL, paneId)}
        style={{ ...GLYPH, padding: "0 0 0 4px" }}
      >
        {start ? "◂" : "▸"}
      </span>
    </div>
  );
}

export function LeftColumn({
  paneId,
  sessionId,
  workspace,
  shape,
  tab,
  width,
  start,
}: {
  paneId: number;
  sessionId: string;
  workspace: string | null;
  shape: string | null;
  tab: LeftTab;
  width: number;
  start: boolean;
}): React.ReactElement {
  return (
    <div
      data-editor-area="left"
      data-left-tab={tab}
      style={{
        flex: `0 1 ${width}px`,
        minWidth: 0,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        background: SUNK,
        [start ? "borderRight" : "borderLeft"]: DIVIDER,
        minHeight: 0,
      }}
    >
      <TabRow paneId={paneId} shown={tab} start={start} />
      <div
        data-editor-tree="1"
        style={{
          flex: 1,
          overflow: "auto",
          minHeight: 0,
          display: tab === "files" ? undefined : "none",
        }}
      >
        <FileTree key={sessionId} sessionId={sessionId} paneId={paneId} />
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          flexDirection: "column",
          display: tab === "search" ? "flex" : "none",
        }}
      >
        <SearchTab key={sessionId} sessionId={sessionId} paneId={paneId} />
      </div>
      {tab === "open" && <OpenTab />}
      {tab === "activity" && <ActivityTab paneId={paneId} workspace={workspace} />}
      {tab === "search" ? (
        <div data-editor-search-keys="1" style={{ ...FOOT, fontSize: 10, color: "#4a4e55" }}>
          ⌘⇧F · ↵ next · ⌘⇧↵ replace all
        </div>
      ) : (
        <div
          data-editor-workspace="1"
          title={workspace || ""}
          style={{ ...FOOT, fontSize: 10.5, color: "#62676f" }}
        >
          {workspaceFoot(workspace, shape)}
        </div>
      )}
    </div>
  );
}
