// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's state as App holds it, and what is read from it: the panes with their forms, the
// grid they stand in, the open view, the top bar's open card, the open rows of the picker, and the
// last snapshot of each pane's controller.

import type * as React from "react";
import type { PaneView, SessionRow } from "../controller";
import type { Cell } from "../surface/tiling";
import { PaneDrawnPickerLine } from "../vocabulary/signals.gen";
import type { ViewState } from "./open_view";

export interface Armed {
  ws: string;
  isDefault: boolean;
}

export interface AppPane extends Cell {
  name: string;
  driver: string | null;
  unbound: boolean;
  editing: boolean;
  nameVal: string;
  wsQ: string;
  armed: Armed | null;
  pickerHalf: PaneDrawnPickerLine;
  wsSelIdx: number;
  modelSelIdx: number | null;
  guidanceSel?: number;
  lengthSel?: number;
  toneSel?: number;
  guidance?: string | null;
  length?: string;
  tone?: string;
  ws?: string;
  shape?: string;
  runRoot?: string;
  childSid?: string;
}

type Snapshots = Record<number, PaneView>;

export interface AppState {
  vs: ViewState;
  panes: AppPane[];
  focused: number;
  cols: number;
  rows: number;
  colW: number[];
  rowW: number[];
  ddFor: number | null;
  wsFor: number | null;
  driverExpandedGroups: Record<string, boolean>;
  driverExpandedCli: string | null;
  driverExpandedFamily: string | null;
  pickerExpandedWs: Record<string, boolean>;
  pickerPagedByWs: Record<string, { rows: SessionRow[]; total: number }>;
  controllerSnapshots: Snapshots;
  winW: number;
  metaSplit: number;
}

export type AppHost = Pick<React.Component<object, AppState>, "state" | "setState">;

export const newPaneFields = (id: number): AppPane => ({
  id,
  col: 1,
  row: 1,
  cw: 1,
  rh: 1,
  name: "pane-" + id,
  driver: null,
  unbound: true,
  editing: false,
  nameVal: "",
  wsQ: "",
  armed: null,
  pickerHalf: PaneDrawnPickerLine.WS,
  wsSelIdx: 0,
  modelSelIdx: null,
});

export const paneOf = (state: AppState, paneId: number): AppPane | undefined =>
  state.panes.find((pane) => pane.id === paneId);

export const focusedPane = (state: AppState): AppPane =>
  paneOf(state, state.focused) ?? state.panes[0];

export const snapshotOf = (state: AppState, paneId: number): PaneView | undefined =>
  state.controllerSnapshots[paneId];

export const paneTitle = (state: AppState, pane: AppPane): string =>
  snapshotOf(state, pane.id)?.sessionName || pane.name;

export const showsBinding = (pane: AppPane, snapshots: Snapshots): boolean =>
  !pane.unbound || !!snapshots[pane.id]?.sessionId;

export function showsPicker(state: AppState, paneId: number): boolean {
  const pane = paneOf(state, paneId);
  return !!pane && !showsBinding(pane, state.controllerSnapshots);
}

export function patchPane(host: AppHost, paneId: number, patch: Partial<AppPane>): void {
  host.setState((state) => ({
    panes: state.panes.map((pane) => (pane.id === paneId ? { ...pane, ...patch } : pane)),
  }));
}
