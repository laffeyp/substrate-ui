// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's footer (sprint 220; plan PLAN-2026-11-04-shell-to-react-r5.md, B2): the focused
// session's status, its name, and the key hint. Styles are the footer line's in
// the dc-runtime template (`web/reveal.html` at `d4322e1`).
// The status span is drawn when empty, as the template drew it, so the gaps stay where they were.
//
// The footer's text (sprint 218; plan PLAN-2026-11-04-shell-to-react-r5.md, B2).
//
// Status reads the focused pane's controller snapshot: "● finalised" once its session has ended, "●
// live" while it is connected, "○ <state>" while connecting, reconnecting or closed, and nothing
// with no session. The dc-runtime template (`web/reveal.html` at `d4322e1`) read `ended`, which
// nothing set, so it said "● live" in every state (open item 34), and a design-tool prop drew a
// made-up rate-limit line (F356, F328).

import * as React from "react";
import { useSyncExternalStore } from "react";
import { chrome } from "../app/state/chrome";
import { shell } from "../app/state/shell";
import { editor } from "../editor/editor_pane_state";
import { meta } from "../views/meta_state";
import type { ConnectionState } from "../controller";
import { PaneDrawnConnection } from "../vocabulary/signals.gen";

export interface FooterInput {
  unbound: boolean;
  title: string | null;
  surfaceOpen: boolean;
  editorOpen?: boolean;
  recordSeq?: number | null;
  rateLimited?: boolean;
  snapshot: {
    sessionId: string | null;
    endedReason: string | null;
    connection: ConnectionState;
  } | null;
}

export interface FooterText {
  status: string;
  statusColor: string;
  record: string;
  hint: string;
}

const LIVE = "#82a5c8";
const QUIET = "#62676f";

export function footerText(input: FooterInput): FooterText {
  const snap = input.snapshot;
  let status = "";
  let statusColor = QUIET;
  if (input.rateLimited) {
    status = "◌ rate-limited · retry 3/6 in 14s";
    statusColor = "#7fb3b8";
  } else if (snap && snap.endedReason) status = "● finalised";
  else if (snap && snap.sessionId) {
    if (snap.connection === PaneDrawnConnection.CONNECTED) {
      status = "● live";
      statusColor = LIVE;
    } else status = "○ " + snap.connection;
  }
  return {
    status,
    statusColor,
    record:
      (input.unbound ? "unbound — pick a workspace" : input.title ? "session " + input.title : "") +
      (input.editorOpen && !input.surfaceOpen && input.recordSeq != null
        ? ` · seq ${input.recordSeq} selected`
        : ""),
    hint: input.surfaceOpen
      ? "esc back to session"
      : input.editorOpen
        ? "⌘⇧E back to the pane · ⌘M meta"
        : "⌘M toggles meta",
  };
}

export function Footer(): React.ReactElement {
  const ch = useSyncExternalStore(chrome.subscribe, chrome.getSnapshot, chrome.getSnapshot);
  const snaps = useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot);
  const snap = snaps.snapshots[ch.focusedPane] ?? null;
  const showing = useSyncExternalStore(
    editor.subscribe,
    editor.getSnapshot,
    editor.getSnapshot,
  ).showing;
  const sel = useSyncExternalStore(meta.subscribe, meta.getSnapshot, meta.getSnapshot).sel;
  const text = footerText({
    unbound: ch.unbound,
    title: ch.title,
    surfaceOpen: ch.surfaceOpen,
    editorOpen: ch.editorOpen,
    recordSeq: showing === "meta" ? sel : null,
    rateLimited: ch.rateLimited,
    snapshot: snap,
  });
  return (
    <div
      data-footer="1"
      style={{
        display: "flex",
        gap: 16,
        padding: "7px 16px",
        background: "#2a2d33",
        fontSize: 11,
        color: "#62676f",
        flex: "none",
      }}
    >
      <span data-footer-status="1" style={{ color: text.statusColor }}>
        {text.status}
      </span>
      <span>{text.record}</span>
      <span style={{ marginLeft: "auto" }}>{text.hint}</span>
    </div>
  );
}
