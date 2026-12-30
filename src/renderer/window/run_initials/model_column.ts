// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The picker's model column: its rows as the form draws them, what a click on a row or on its arrow
// does, and the row the light is on.

import { paneDriverOf } from "../../app/derive/app_inputs";
import type { ModelRowView } from "../../app/state/picker";
import type { PaneView } from "../../controller";
import { snapshotOf, type AppHost, type AppPane } from "../app_state";
import { paneRegistry } from "../pane_registry";
import type { TopBarCards } from "../top_bar_cards";
import { modelRows, type ModelPick, type ModelRow, type ModelToggle } from "./model_rows";
import type { PickerActions } from "./picker_actions";
import { stopClick } from "./stop_click";

export interface ModelColumnRow extends ModelRowView {
  isGroup: boolean;
  expanded: boolean;
  expandable: boolean;
  current: boolean;
}

export function litModelRow(pane: AppPane, rows: readonly { current: boolean }[]): number {
  if (pane.modelSelIdx !== null) return pane.modelSelIdx;
  return Math.max(
    0,
    rows.findIndex((row) => row.current),
  );
}

export class ModelColumn {
  private readonly host: AppHost;
  private readonly actions: PickerActions;
  private readonly cards: TopBarCards;

  constructor(host: AppHost, actions: PickerActions, cards: TopBarCards) {
    this.host = host;
    this.actions = actions;
    this.cards = cards;
  }

  rows(pane: AppPane, snapshot: PaneView | undefined): ModelColumnRow[] {
    const { state } = this.host;
    return modelRows({
      groups: snapshot?.driverGroups ?? [],
      roster: snapshot?.driverRoster ?? [],
      cliVersions: snapshot?.cliVersions ?? null,
      currentDriver: paneDriverOf(pane, snapshotOf(state, pane.id)),
      expandedGroups: state.driverExpandedGroups,
      expandedCli: state.driverExpandedCli,
      expandedFamily: state.driverExpandedFamily,
    }).map((row) => this.columnRow(pane, row));
  }

  private columnRow(pane: AppPane, row: ModelRow): ModelColumnRow {
    const { pick, toggle } = row;
    if (row.note)
      return {
        label: row.label,
        indent: row.indent,
        lit: "0",
        cursor: "default",
        liveRow: false,
        greyRow: true,
        bg: "transparent",
        color: "#8a9099",
        isGroup: false,
        current: false,
        expanded: false,
        expandable: false,
        chevron: " ",
        toggleExpand: () => undefined,
        pick: (event) => stopClick(event),
      };
    return {
      label: row.label,
      indent: row.indent,
      lit: "0",
      cursor: "pointer",
      liveRow: true,
      greyRow: false,
      bg: "transparent",
      color: row.current ? "#e2e5e9" : "#b9bec5",
      isGroup: row.isGroup,
      current: row.current,
      expanded: row.expanded,
      expandable: row.expandable,
      chevron: row.expandable ? (row.expanded ? "▾" : "▸") : " ",
      toggleExpand: toggle ? this.toggling(toggle) : () => undefined,
      pick: "driver" in pick ? () => this.pick(pane, pick) : this.toggling(pick),
    };
  }

  private toggling(what: ModelToggle): (event?: unknown) => void {
    return (event) => {
      stopClick(event);
      this.toggle(what);
    };
  }

  private toggle(what: ModelToggle): void {
    if ("group" in what)
      this.host.setState((state) => ({
        driverExpandedGroups: {
          ...state.driverExpandedGroups,
          [what.group]: !state.driverExpandedGroups[what.group],
        },
      }));
    else if ("cli" in what)
      this.host.setState((state) => ({
        driverExpandedCli: state.driverExpandedCli === what.cli ? null : what.cli,
        driverExpandedFamily: null,
      }));
    else
      this.host.setState((state) => ({
        driverExpandedFamily: state.driverExpandedFamily === what.family ? null : what.family,
      }));
  }

  private pick(pane: AppPane, { driver, version }: ModelPick): void {
    this.cards.noteModelPicked();
    this.host.setState((state) => ({
      ddFor: null,
      driverExpandedCli: null,
      driverExpandedFamily: null,
      panes: state.panes.map((other) => (other.id === pane.id ? { ...other, driver } : other)),
    }));
    const registry = paneRegistry();
    registry?.pickDriver(driver);
    registry?.pickDriverVersion(driver, version);
    if (pane.armed) this.actions.enterGuidance(pane.id);
  }
}
