// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's substrate terminal: the pane's transcript, its activity line, its background tasks
// and its input bar, docked under the centre or at its right; and the sill it folds to, where a
// typed character opens it again.

import * as React from "react";
import { DIVIDER, GLYPH, LABEL } from "./EditorColumn";
import { foldColumn } from "./editor_layout";
import type { EditorState } from "./editor_pane_state";
import { LOOK, transcriptVars, type Look, type Scheme } from "../surface/appearance/look";
import { transcriptTypeStyle, type TerminalType } from "../surface/appearance/terminal_typography";
import { ADD_HINT } from "../surface/control_notes";
import { setFindScope } from "../surface/find";
import { FindBar } from "../surface/FindBar";
import { InputBar } from "../surface/input/InputBar";
import { paneInput, setText } from "../surface/input/input_draft";
import { BackgroundTaskRows } from "../views/BackgroundTaskRows";
import { SessionBarLine } from "../views/SessionBarLine";
import { TranscriptView } from "../views/transcript/TranscriptView";
import { EditorColumnFoldedCause } from "../vocabulary/signals.gen";

function typeIntoInputBar(paneId: number, character: string): void {
  setText(paneId, paneInput(paneId).text + character);
  foldColumn("bottom", false, EditorColumnFoldedCause.KEY, paneId);
  requestAnimationFrame(() => {
    const box = document.querySelector<HTMLTextAreaElement>(
      '[data-editor-area="bottom"] textarea[data-input-bar]',
    );
    if (box) {
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
  });
}

export function EditorSill({
  paneId,
  look,
  parked,
}: {
  paneId: number;
  look: Look;
  parked: boolean;
}): React.ReactElement {
  return (
    <div
      data-editor-sill="1"
      onKeyDownCapture={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.key.length !== 1) return;
        event.preventDefault();
        typeIntoInputBar(paneId, event.key);
      }}
      style={{
        flex: "none",
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "0 12px",
        borderTop: DIVIDER,
        background: LOOK[look].ground,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <InputBar paneId={paneId} compact />
      </div>
      <span
        data-editor-fold="bottom"
        onClick={() => foldColumn("bottom", false, EditorColumnFoldedCause.RAIL, paneId)}
        style={{ ...GLYPH, fontSize: 10.5 }}
      >
        ▴ history{parked ? <span style={{ color: "#82a5c8" }}> · ◐ parked</span> : null}
      </span>
    </div>
  );
}

export function EditorTerminal({
  paneId,
  fontSize,
  dock,
  size,
  look,
  scheme,
  terminalType,
}: {
  paneId: number;
  fontSize: number;
  dock: EditorState["dock"];
  size: number;
  look: Look;
  scheme: Scheme;
  terminalType: TerminalType;
}): React.ReactElement {
  return (
    <div
      data-editor-area="bottom"
      data-editor-dock={dock}
      style={
        dock === "bottom"
          ? {
              height: size,
              flex: "none",
              display: "flex",
              flexDirection: "column",
              borderTop: DIVIDER,
              background: LOOK[look].ground,
              minHeight: 0,
            }
          : {
              flex: `0 1 ${size}px`,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              borderLeft: DIVIDER,
              background: LOOK[look].ground,
              minHeight: 0,
            }
      }
    >
      <div
        data-editor-terminal-head="1"
        title={ADD_HINT}
        style={{ flex: "none", padding: "6px 16px 2px", display: "flex", ...LABEL }}
      >
        SUBSTRATE TERMINAL
        <span style={{ flex: 1 }} />
        <span
          data-editor-fold="bottom"
          title="fold the terminal (⌘J)"
          onClick={() => foldColumn("bottom", true, EditorColumnFoldedCause.RAIL, paneId)}
          style={GLYPH}
        >
          ▾
        </span>
      </div>
      <div style={{ flex: "none" }}>
        <FindBar view="meta" />
      </div>
      <div
        onClick={() => setFindScope("transcript")}
        style={{
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
          padding: "2px 16px",
          minWidth: 0,
          minHeight: 0,
          ...transcriptTypeStyle(fontSize, LOOK[look].terminalLineHeight),
          ...transcriptVars(LOOK[look], scheme, terminalType),
        }}
      >
        <div data-vm-transcript-mount="editor" data-pane-id={String(paneId)}>
          <div data-vm-atom-root="editor" data-pane-id={String(paneId)}>
            <TranscriptView paneId={paneId} view="reveal" />
          </div>
        </div>
      </div>
      <div style={{ flex: "none" }}>
        <SessionBarLine paneId={paneId} view="meta" />
      </div>
      <div style={{ flex: "none" }}>
        <BackgroundTaskRows paneId={paneId} view="meta" />
      </div>
      <div style={{ flex: "none", padding: "4px 16px 10px" }}>
        <InputBar paneId={paneId} />
      </div>
    </div>
  );
}
