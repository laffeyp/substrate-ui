// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The picker of the window's unbound panes: what each shows, what a key in it does, and the folder
// dialog. It is put together here from its actions, its two columns and its keys.

import type { PickerView } from "../../app/state/picker";
import { focusedPane, snapshotOf, type AppHost } from "../app_state";
import type { PaneSignals } from "../pane_signals";
import type { TopBarCards } from "../top_bar_cards";
import { ModelColumn } from "./model_column";
import { PickerActions } from "./picker_actions";
import { PickerKeys, type PickerKey } from "./picker_keys";
import { pickerView } from "./picker_view";
import { WorkspaceColumn } from "./workspace_column";

export class PanePicker {
  private readonly host: AppHost;
  private readonly actions: PickerActions;
  private readonly models: ModelColumn;
  private readonly workspaces: WorkspaceColumn;
  private readonly keys: PickerKeys;

  constructor(host: AppHost, paneSignals: PaneSignals, cards: TopBarCards) {
    this.host = host;
    this.actions = new PickerActions(host, paneSignals);
    this.models = new ModelColumn(host, this.actions, cards);
    this.workspaces = new WorkspaceColumn(host, this.actions, paneSignals);
    this.keys = new PickerKeys(host, this.actions, this.models, this.workspaces);
  }

  views(): Record<number, PickerView> {
    const { state } = this.host;
    const snapshot = snapshotOf(state, focusedPane(state).id);
    const paneWidth = state.winW / state.cols;
    return Object.fromEntries(
      state.panes
        .filter((pane) => pane.unbound)
        .map((pane) => [
          pane.id,
          pickerView(pane, {
            workspaceRows: this.workspaces.rows(pane, snapshot?.recentWorkspaces ?? []),
            modelRows: this.models.rows(pane, snapshot),
            paneWidth,
            actions: this.actions,
            onKey: (event) => this.keys.press(pane.id, event),
          }),
        ]),
    );
  }

  press(paneId: number, event: PickerKey): void {
    this.keys.press(paneId, event);
  }

  chooseFolder(paneId: number): Promise<void> {
    return this.actions.chooseFolder(paneId);
  }
}
