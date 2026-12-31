// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Tells the main process what the menu greys and ticks by: the open view, the focus inside the
// editor, the number of panes, the focused pane's session and turn, whether a page covers the pane,
// and what is shown.
// It sends on a change only.

import type { MenuState } from "../../shared/menu_state";
import { getToolOutputMode } from "../display_settings/tool_output_mode";
import { editorFor } from "../editor/editor_pane_state";
import { settings } from "../surface/viewer_settings";
import { snapshotOf, type AppHost, type AppState } from "./app_state";
import { editorFocus, isRunning } from "./key_actions";
import { pageOf, Surface } from "./open_view";

function focusOf(isEditor: boolean): MenuState["focus"] {
  const { editorTree, editorCode, editorTerminal } = editorFocus(isEditor);
  if (editorTree) return "tree";
  if (editorCode) return "code";
  return editorTerminal ? "terminal" : null;
}

export function menuStateOf(state: AppState): MenuState {
  const { view } = state.vs;
  const isEditor = view === "editor";
  return {
    view: isEditor ? "editor" : "panes",
    focus: focusOf(isEditor),
    panes: state.panes.length,
    session: !!snapshotOf(state, state.focused)?.sessionId,
    running: isRunning(state),
    page: pageOf(state.vs) !== null,
    meta:
      view === "meta" || (isEditor && editorFor(state.focused).getSnapshot().showing === "meta"),
    assays: view === Surface.Assay,
    toolOutput: getToolOutputMode().mode === "expanded",
    thinking: settings.getSnapshot().thinkingOpen,
  };
}

export class MenuStateSender {
  private readonly host: AppHost;
  private sent = "";

  constructor(host: AppHost) {
    this.host = host;
  }

  send(): void {
    const next = menuStateOf(this.host.state);
    const written = JSON.stringify(next);
    if (written === this.sent) return;
    this.sent = written;
    const { native } = window as unknown as { native?: { menuState?: (state: MenuState) => void } };
    native?.menuState?.(next);
  }
}
