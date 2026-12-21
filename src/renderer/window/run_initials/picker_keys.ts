// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The keys of a pane's picker. On the GUIDANCE, LENGTH and TONE lines the side arrows move the
// light, Enter picks and Escape goes back a line; in the model column and the workspace column the
// arrows walk the rows and open and fold them.

import {
  PaneDrawnPickerLine,
  PickerFolderDisarmedCause,
  PickerLineEnteredLine,
} from "../../vocabulary/signals.gen";
import { paneOf, patchPane, snapshotOf, type AppHost, type AppPane } from "../app_state";
import { treeKey, type TreeItem } from "../tree_keys";
import {
  GUIDANCE_OPTIONS,
  LENGTH_OPTIONS,
  TONE_OPTIONS,
  type ChoiceOption,
  type SelKey,
} from "./control_lines";
import { litModelRow, type ModelColumn, type ModelColumnRow } from "./model_column";
import type { PickerActions } from "./picker_actions";
import type { WorkspaceColumn, WorkspaceColumnRow } from "./workspace_column";
import { lineStep, tabFill, within } from "./workspace_rows";

export interface PickerKey {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  preventDefault(): void;
}

interface ControlLine {
  options: readonly ChoiceOption[];
  selected: SelKey;
  start: number;
  back: PickerLineEnteredLine;
  pick: (at: number) => void;
}

interface TreeRow extends TreeItem {
  toggleExpand: () => void;
  pick: () => void;
}

const LIT_MODEL = '[data-model-half] [data-lit="1"]';
const LIT_WORKSPACE = '[data-ws-lit="1"]';

const opensRow = (event: PickerKey): boolean => event.shiftKey || event.altKey;
const isOpen = (row: ModelColumnRow): boolean => row.expandable && row.expanded;
const isFolded = (row: ModelColumnRow): boolean => row.expandable && !row.expanded;

function showRow(selector: string): void {
  setTimeout(() => {
    for (const row of document.querySelectorAll(selector)) row.scrollIntoView({ block: "nearest" });
  }, 0);
}

function treeRows(rows: readonly WorkspaceColumnRow[]): TreeRow[] {
  const flat: TreeRow[] = [];
  for (const row of rows) {
    const parent = flat.length;
    const toggleExpand = () => row.toggleExpand();
    flat.push({
      expandable: row.expandable,
      expanded: row.expanded,
      parent: null,
      toggleExpand,
      pick: () => row.pick(),
    });
    for (const session of row.sessions)
      flat.push({
        expandable: false,
        expanded: false,
        parent,
        toggleExpand,
        pick: () => session.pick(),
      });
  }
  return flat;
}

export class PickerKeys {
  private readonly host: AppHost;
  private readonly actions: PickerActions;
  private readonly models: ModelColumn;
  private readonly workspaces: WorkspaceColumn;

  constructor(
    host: AppHost,
    actions: PickerActions,
    models: ModelColumn,
    workspaces: WorkspaceColumn,
  ) {
    this.host = host;
    this.actions = actions;
    this.models = models;
    this.workspaces = workspaces;
  }

  press(paneId: number, event: PickerKey): void {
    const pane = paneOf(this.host.state, paneId);
    if (!pane?.unbound) return;
    const line = pane.armed ? this.controlLine(pane) : null;
    if (line) this.pressControlLine(pane, line, event);
    else if (pane.armed && pane.pickerHalf === PaneDrawnPickerLine.MODEL)
      this.pressModel(pane, event);
    else this.pressWorkspace(pane, event);
  }

  private controlLine(pane: AppPane): ControlLine | null {
    switch (pane.pickerHalf) {
      case PaneDrawnPickerLine.GUIDANCE:
        return {
          options: GUIDANCE_OPTIONS,
          selected: "guidanceSel",
          start: 0,
          back: PickerLineEnteredLine.MODEL,
          pick: (at) => this.actions.pickGuidance(pane.id, GUIDANCE_OPTIONS[at]),
        };
      case PaneDrawnPickerLine.LENGTH:
        return {
          options: LENGTH_OPTIONS,
          selected: "lengthSel",
          start: 1,
          back: PickerLineEnteredLine.GUIDANCE,
          pick: (at) => this.actions.pickLength(pane.id, LENGTH_OPTIONS[at]),
        };
      case PaneDrawnPickerLine.TONE:
        return {
          options: TONE_OPTIONS,
          selected: "toneSel",
          start: 1,
          back: PickerLineEnteredLine.LENGTH,
          pick: (at) => this.actions.pickTone(pane.id, TONE_OPTIONS[at]),
        };
      default:
        return null;
    }
  }

  private pressControlLine(pane: AppPane, line: ControlLine, event: PickerKey): void {
    const step = lineStep(line.options.length, pane[line.selected] ?? line.start, event.key);
    if (!step) return;
    event.preventDefault();
    if ("move" in step) patchPane(this.host, pane.id, { [line.selected]: step.move });
    else if ("pick" in step) line.pick(step.pick);
    else this.actions.goBack(pane.id, line.back);
  }

  private pressModel(pane: AppPane, event: PickerKey): void {
    const { state } = this.host;
    const rows = this.models.rows(pane, snapshotOf(state, state.focused));
    if (!rows.length) return;
    const take = this.modelStep(pane, rows, within(litModelRow(pane, rows), rows.length), event);
    if (!take) return;
    event.preventDefault();
    take();
  }

  private modelStep(
    pane: AppPane,
    rows: ModelColumnRow[],
    at: number,
    event: PickerKey,
  ): (() => void) | null {
    const row = rows[at];
    const toggle = () => {
      this.lightModel(pane.id, at);
      if (row.expandable) row.toggleExpand();
    };
    switch (event.key) {
      case "ArrowDown":
        return () => this.goDownModels(pane.id, rows, at);
      case "ArrowUp":
        return () => this.lightModel(pane.id, (at - 1 + rows.length) % rows.length);
      case "ArrowRight":
        return isFolded(row) ? toggle : null;
      case "ArrowLeft":
        return isOpen(row) ? toggle : () => this.leaveModelRow(pane.id, rows, at);
      case "Enter":
        return opensRow(event) ? toggle : () => this.pickModel(pane.id, rows, at);
      case "Escape":
        return () => this.actions.disarm(pane.id, PickerFolderDisarmedCause.ESCAPE);
      default:
        return null;
    }
  }

  private goDownModels(paneId: number, rows: ModelColumnRow[], at: number): void {
    if (at + 1 >= rows.length) {
      const column = document.querySelector(`[data-pane="${paneId}"] [data-model-scroll]`);
      const scrolls = !!column && column.scrollHeight > column.clientHeight;
      this.lightModel(paneId, scrolls ? at : 0);
      return;
    }
    const next = rows[at + 1];
    const group = rows
      .slice(0, at + 1)
      .reverse()
      .find((row) => row.isGroup);
    if (next.isGroup && !next.expanded && group?.expanded) next.toggleExpand();
    this.lightModel(paneId, at + 1);
  }

  private leaveModelRow(paneId: number, rows: ModelColumnRow[], at: number): void {
    let parent = at - 1;
    while (parent >= 0 && rows[parent].indent >= rows[at].indent) parent--;
    if (parent < 0 || !rows[parent].expanded) {
      this.actions.disarm(paneId, PickerFolderDisarmedCause.ARROW_LEFT);
      return;
    }
    this.lightModel(paneId, parent);
    rows[parent].toggleExpand();
  }

  private pickModel(paneId: number, rows: ModelColumnRow[], at: number): void {
    this.lightModel(paneId, at);
    rows[at].pick();
  }

  private lightModel(paneId: number, at: number): void {
    patchPane(this.host, paneId, { modelSelIdx: at });
    showRow(LIT_MODEL);
  }

  private pressWorkspace(pane: AppPane, event: PickerKey): void {
    const { state } = this.host;
    const recent = snapshotOf(state, state.focused)?.recentWorkspaces ?? [];
    const rows = this.workspaces.rows(pane, recent);
    const flat = treeRows(rows);
    if (!flat.length) return;
    if (event.key === "Tab") {
      this.fillPath(pane.id, rows, event);
      return;
    }
    const step = treeKey(flat, within(pane.wsSelIdx, flat.length), event);
    if (!step) return;
    event.preventDefault();
    if ("move" in step) this.lightWorkspace(pane.id, step.move);
    else if ("toggle" in step) flat[step.toggle].toggleExpand();
    else if ("fold" in step) {
      this.lightWorkspace(pane.id, step.fold);
      flat[step.fold].toggleExpand();
    } else flat[step.pick].pick();
  }

  private fillPath(paneId: number, rows: WorkspaceColumnRow[], event: PickerKey): void {
    const path = tabFill(rows);
    if (path === null) return;
    event.preventDefault();
    patchPane(this.host, paneId, { wsQ: path, wsSelIdx: 0 });
  }

  private lightWorkspace(paneId: number, at: number): void {
    patchPane(this.host, paneId, { wsSelIdx: at });
    showRow(LIT_WORKSPACE);
  }
}
