// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the panes view draws (sprint 321; plan PLAN-2026-11-04-shell-to-react-r5.md, E2). App owns
// the panes, the focus and the grid; after each render it writes the grid's tracks and gutters and
// each pane's place, emphasis and kind here, with the focus and gutter actions.
// src/renderer/window/PanesView.tsx draws them.

import { createStore } from "../../surface/store";

type Handler = (ev?: { preventDefault(): void }) => void;

export interface PaneCellView {
  id: number;
  gridCol: string;
  gridRow: string;
  opacity: string;
  session: boolean;
  focus: Handler;
}

export interface PanesView {
  cols: string;
  rows: string;
  fontSize: number;
  panes: PaneCellView[];
  colGutters: { left: string; grab: Handler }[];
  rowGutters: { top: string; grab: Handler }[];
}

const KEY = "__substratePanes";
const scope = globalThis as unknown as Record<
  string,
  ReturnType<typeof createStore<{ view: PanesView | null }>> | undefined
>;
export const panes =
  scope[KEY] ?? (scope[KEY] = createStore<{ view: PanesView | null }>({ view: null }));
