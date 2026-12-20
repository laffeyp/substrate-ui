// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The picker's workspace column: its rows as the form draws them, and what a click does. A folder
// is armed, a row opens on the sessions in it, and a session is attached to the pane.

import type { WsRowView, WsSessionView } from "../../app/state/picker";
import type { SessionRow, WorkspaceRow } from "../../controller";
import { PaneBoundHow } from "../../vocabulary/signals.gen";
import { patchPane, type AppHost, type AppPane } from "../app_state";
import { paneRegistry } from "../pane_registry";
import type { PaneSignals } from "../pane_signals";
import type { PickerActions } from "./picker_actions";
import { stopClick } from "./stop_click";
import {
  ROW_SESSIONS,
  workspaceRows,
  type PickerRow,
  type PickerSession,
  type RowKind,
} from "./workspace_rows";

export interface WorkspaceColumnRow extends WsRowView {
  kind: RowKind;
  expandable: boolean;
}

const lightOf = (isLit: boolean) => (isLit ? "#2e3138" : "transparent");

export class WorkspaceColumn {
  private readonly host: AppHost;
  private readonly actions: PickerActions;
  private readonly paneSignals: PaneSignals;

  constructor(host: AppHost, actions: PickerActions, paneSignals: PaneSignals) {
    this.host = host;
    this.actions = actions;
    this.paneSignals = paneSignals;
  }

  rows(pane: AppPane, recentWorkspaces: readonly WorkspaceRow[]): WorkspaceColumnRow[] {
    if (!pane.unbound) return [];
    const { state } = this.host;
    const { rows } = workspaceRows({
      recentWorkspaces,
      inherit: this.inherited(pane),
      typed: pane.wsQ,
      armed: pane.armed,
      pickerHalf: pane.pickerHalf,
      sel: pane.wsSelIdx,
      expanded: state.pickerExpandedWs,
      paged: state.pickerPagedByWs,
    });
    return rows.map((row) => this.columnRow(pane, row));
  }

  private inherited(pane: AppPane): { path: string; name: string } | null {
    const other = this.host.state.panes.find(
      (candidate) => candidate.id !== pane.id && !candidate.unbound && !!candidate.ws,
    );
    return other?.ws ? { path: other.ws, name: other.name } : null;
  }

  private columnRow(pane: AppPane, row: PickerRow): WorkspaceColumnRow {
    return {
      kind: row.kind,
      path: row.path,
      meta: row.meta,
      key: row.key,
      expanded: row.expanded,
      expandable: row.expandable,
      c: row.lit ? "#e2e5e9" : "#b9bec5",
      bg: lightOf(row.lit),
      litAttr: row.lit ? "1" : "0",
      chevron: row.expandable ? (row.expanded ? "▾" : "▸") : " ",
      toggleExpand: (event) => {
        if (!row.expandable) return;
        stopClick(event);
        this.toggle(row.expandKey);
      },
      sessions: row.sessions.map((session) => this.sessionRow(pane, session)),
      pick: () => this.pick(pane.id, row),
    };
  }

  private sessionRow(pane: AppPane, session: PickerSession): WsSessionView {
    return {
      name: session.name,
      driver: session.driver,
      statusLabel: session.statusLabel,
      dotColor: session.dotColor,
      sessionIdShort: session.idShort,
      pick: () => this.attach(pane, session.row),
      bg: lightOf(session.lit),
      litAttr: session.lit ? "1" : "0",
    };
  }

  private pick(paneId: number, row: PickerRow): void {
    if (row.kind === "choose") {
      void this.actions.chooseFolder(paneId);
      return;
    }
    const isDefault = row.kind === "default";
    this.actions.arm(paneId, { ws: isDefault ? "" : row.path, isDefault });
  }

  private attach(pane: AppPane, session: SessionRow): void {
    const registry = paneRegistry();
    if (!registry || !session.sessionId) return;
    this.paneSignals.boundBy(pane.id, PaneBoundHow.ATTACH);
    patchPane(this.host, pane.id, {
      unbound: false,
      ws: session.workspacePath || "",
      shape: session.workspaceShape || "flat",
      name: session.name || pane.name,
    });
    void registry.attachExisting(session.sessionId);
  }

  private toggle(path: string): void {
    const { pickerExpandedWs, pickerPagedByWs } = this.host.state;
    const wasOpen = !!pickerExpandedWs[path];
    this.host.setState((state) => ({
      pickerExpandedWs: { ...state.pickerExpandedWs, [path]: !wasOpen },
    }));
    if (wasOpen || pickerPagedByWs[path]) return;
    paneRegistry()
      ?.loadSessionsByWorkspace(path, 0, ROW_SESSIONS)
      .then(({ rows, total }) => {
        this.host.setState((state) => ({
          pickerPagedByWs: { ...state.pickerPagedByWs, [path]: { rows, total } },
        }));
      })
      .catch(() => undefined);
  }
}
