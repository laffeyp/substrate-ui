// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's dialog: the settings, the export of a record, the confirm that ends a named session,
// the command palette or the keyboard shortcuts. src/renderer/window/dialog_state.ts says which one
// is open.

import * as React from "react";
import { useSyncExternalStore } from "react";
import { cancelButton, cancelDialog, confirmDialog, DialogFrame } from "./DialogFrame";
import { closeDialog, dialogs, runFromPalette } from "./dialog_state";
import { KeyboardShortcutsDialog } from "./KeyboardShortcutsDialog";
import { SettingsDialog } from "./SettingsDialog";
import { CommandPalette } from "../surface/CommandPalette";
import { DialogClosedOutcome, PaneDrawnConnection } from "../vocabulary/signals.gen";

interface VmLike {
  snapshot?(): {
    sessionId: string | null;
    connection: string;
    parkReason: unknown;
    endedReason: unknown;
  } | null;
  interruptTurn?(): Promise<unknown>;
  endSession(reason: string): unknown;
}

function ExportDialog(): React.ReactElement {
  return (
    <DialogFrame style={{ gap: 12, fontSize: 12 }}>
      <div style={{ fontSize: 9.5, letterSpacing: ".14em", color: "#62676f" }}>
        EXPORT RECORD · 01M1684 · fix-race-in-metering · 244 ev
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11.5 }}>
        <div
          style={{
            display: "flex",
            gap: 10,
            padding: "8px 12px",
            background: "#2e3138",
            borderRadius: 6,
          }}
        >
          <span style={{ color: "#e2e5e9" }}>.record directory</span>
          <span style={{ color: "#62676f" }}>
            segments + manifest + blobs + sidecar — replayable
          </span>
          <span style={{ marginLeft: "auto", color: "#62676f" }}>↵</span>
        </div>
        <div
          style={{
            display: "flex",
            gap: 10,
            padding: "8px 12px",
            background: "#1a1c20",
            borderRadius: 6,
          }}
        >
          <span style={{ color: "#b9bec5" }}>events.jsonl</span>
          <span style={{ color: "#4a4e55" }}>flat, single file — read-only</span>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          gap: 10,
          border: "1px solid rgba(255,255,255,.13)",
          borderRadius: 6,
          padding: "8px 12px",
          background: "#1a1c20",
          fontSize: 11.5,
        }}
      >
        <span style={{ color: "#62676f" }}>to</span>
        <span style={{ color: "#e2e5e9" }}>~/exports/fix-race-in-metering.record</span>
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", fontSize: 11.5 }}>
        <span
          onClick={cancelDialog}
          style={{
            color: "#9aa0a8",
            border: "1px solid rgba(255,255,255,.09)",
            borderRadius: 5,
            padding: "4px 14px",
            cursor: "pointer",
          }}
        >
          cancel esc
        </span>
        <span
          onClick={confirmDialog}
          style={{
            color: "#0d1013",
            background: "#82a5c8",
            borderRadius: 5,
            padding: "4px 14px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          export ↵
        </span>
      </div>
    </DialogFrame>
  );
}

async function endSession(): Promise<void> {
  confirmDialog();
  const vm = (window as unknown as { __vm?: VmLike }).__vm;
  if (!vm) return;
  const snap = vm.snapshot ? vm.snapshot() : null;
  const isLive = !!(
    snap &&
    snap.sessionId &&
    snap.connection === PaneDrawnConnection.CONNECTED &&
    !snap.parkReason &&
    !snap.endedReason
  );
  if (isLive && typeof vm.interruptTurn === "function") {
    try {
      await vm.interruptTurn();
    } catch {}
  }
  vm.endSession("user_end");
}

function EndSessionDialog({ title }: { title: string }): React.ReactElement {
  return (
    <DialogFrame style={{ gap: 12 }}>
      <div style={{ color: "#e2e5e9", fontSize: 13 }}>End session {title}?</div>
      <div style={{ color: "#62676f", fontSize: 11.5, lineHeight: 1.7 }}>
        Interrupts the running turn, emits SessionEnded and finalises the record. The record stays
        in records; the session cannot be resumed.
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", fontSize: 11.5 }}>
        <span onClick={cancelDialog} style={cancelButton}>
          cancel esc
        </span>
        <span
          onClick={() => {
            void endSession();
          }}
          style={{
            color: "#e2e5e9",
            background: "#2e3138",
            border: "1px solid rgba(255,255,255,.12)",
            borderRadius: 5,
            padding: "4px 14px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          end session
        </span>
      </div>
    </DialogFrame>
  );
}

export function Dialogs({
  defaultFontSize,
}: {
  defaultFontSize: number;
}): React.ReactElement | null {
  const d = useSyncExternalStore(dialogs.subscribe, dialogs.getSnapshot, dialogs.getSnapshot);
  if (d.open === "settings") return <SettingsDialog defaultFontSize={defaultFontSize} />;
  if (d.open === "end-session") return <EndSessionDialog title={d.title} />;
  if (d.open === "export") return <ExportDialog />;
  if (d.open === "keyboard-shortcuts") return <KeyboardShortcutsDialog />;
  if (d.open === "command-palette")
    return (
      <CommandPalette
        paneId={d.paneId}
        commands={d.commands}
        onRun={runFromPalette}
        onEscape={() => closeDialog(DialogClosedOutcome.ESCAPE)}
        onOutside={cancelDialog}
      />
    );
  return null;
}
