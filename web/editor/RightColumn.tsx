// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's right column when it is not folded: the inspector under the shown file's name, or
// the meta pane under the session's name and its count of events.

import * as React from "react";
import { DIVIDER, GLYPH, SUNK, TAB_ROW } from "./EditorColumn";
import { Inspector } from "./Inspector";
import { foldColumn } from "./editor_layout";
import type { EditorState } from "./editor_pane_state";
import { MetaView } from "../views/MetaView";
import { EditorColumnFoldedCause } from "../vocabulary/signals.gen";

const TITLE: React.CSSProperties = { fontSize: 9.5, letterSpacing: ".12em", color: "#9aa0a8" };

function MetaHead({
  sessionId,
  sessionName,
  eventCount,
}: {
  sessionId: string;
  sessionName: string | null;
  eventCount: number;
}): React.ReactElement {
  return (
    <>
      <span style={TITLE}>META</span>
      <span
        data-record-name="1"
        title={sessionId}
        style={{
          fontSize: 10.5,
          color: "#62676f",
          overflow: "hidden",
          textOverflow: "ellipsis",
          minWidth: 0,
        }}
      >
        {sessionName || sessionId.replace(/^s_/, "").slice(0, 7)}
      </span>
      <span data-record-head="1" style={{ fontSize: 10.5, color: "#62676f", flex: "none" }}>
        · {eventCount} events
      </span>
    </>
  );
}

function InspectorHead({ file }: { file: string | null }): React.ReactElement {
  return (
    <>
      <span style={TITLE}>INSPECTOR</span>
      {file ? (
        <span
          data-inspector-file="1"
          style={{
            fontSize: 10.5,
            color: "#62676f",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {file.slice(file.lastIndexOf("/") + 1)}
        </span>
      ) : null}
    </>
  );
}

export function RightColumn({
  paneId,
  sessionId,
  sessionName,
  eventCount,
  workspace,
  showing,
  file,
  width,
  start,
}: {
  paneId: number;
  sessionId: string;
  sessionName: string | null;
  eventCount: number;
  workspace: string | null;
  showing: EditorState["showing"];
  file: string | null;
  width: number;
  start: boolean;
}): React.ReactElement {
  const metaOpen = showing === "meta";
  return (
    <div
      data-editor-area="right"
      data-showing={showing}
      style={{
        flex: metaOpen ? "0 1 400px" : `0 1 ${width}px`,
        minWidth: 0,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        background: SUNK,
        [start ? "borderRight" : "borderLeft"]: DIVIDER,
        minHeight: 0,
        position: "relative",
      }}
    >
      <div
        style={{
          height: TAB_ROW,
          flex: "none",
          display: "flex",
          alignItems: "center",
          padding: "0 14px",
          gap: 8,
          borderBottom: "1px solid rgba(255,255,255,.055)",
          whiteSpace: "nowrap",
        }}
      >
        {metaOpen ? (
          <MetaHead sessionId={sessionId} sessionName={sessionName} eventCount={eventCount} />
        ) : (
          <InspectorHead file={file} />
        )}
        <span style={{ flex: 1 }} />
        <span
          data-editor-fold="right"
          title={`fold the ${metaOpen ? "meta pane" : "inspector"} (⌥⌘R)`}
          onClick={() => foldColumn("right", true, EditorColumnFoldedCause.RAIL, paneId)}
          style={GLYPH}
        >
          {start ? "◂" : "▸"}
        </span>
      </div>
      {metaOpen ? (
        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          <MetaView paneId={paneId} gutter={false} />
        </div>
      ) : (
        <Inspector paneId={paneId} workspace={workspace} />
      )}
    </div>
  );
}
