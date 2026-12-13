// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the boot script hands the window (sprint 211; plan PLAN-2026-11-04-shell-to-react-r5.md,
// A7).
//
// web/reveal.ts writes here each pane controller's latest snapshot into the store. App subscribes
// to it.
//
// The store lives on the window, made by whichever copy of this module loads first. The page loaded
// two copies while dc-runtime ran (sprint 212); Vite now bundles one.

import type { PaneView } from "../../controller/pane_view";
import { createStore } from "../../surface/store";

export interface ShellState {
  /** Each pane's latest controller snapshot, by pane id. */
  snapshots: Record<number, PaneView>;
  /** The pane whose snapshot changed last; null before the first. */
  changedPane: number | null;
}

interface Shared {
  store: ReturnType<typeof createStore<ShellState>>;
}
const KEY = "__substrateShell";
const scope = globalThis as unknown as Record<string, Shared | undefined>;
const shared: Shared =
  scope[KEY] ??
  (scope[KEY] = {
    store: createStore<ShellState>({ snapshots: {}, changedPane: null }),
  });

export const shell = shared.store;

export function mirrorSnapshot(paneId: number, snap: PaneView): void {
  shell.set((st) => ({ snapshots: { ...st.snapshots, [paneId]: snap }, changedPane: paneId }));
}
