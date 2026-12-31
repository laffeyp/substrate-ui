// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Find (⌘F; sprint 270; plan PLAN-2026-11-04-shell-to-react-r5.md, C3): whether it is open, the
// query, and its scope, the lens last clicked (the transcript or meta's stream). The find bar
// (src/renderer/surface/FindBar.tsx) draws them; the stream lens dims the rows that do not match;
// App counts the stream's matches after each render and writes the count here. ⌘F opens it and
// Escape closes it. In the transcript, next and previous (sprint 745) step through the focused
// pane's matching lines; the transcript marks them all and centres the current one on each step
// and each new query.

import { createStore } from "./store";
import { chrome } from "../app/state/chrome";
import { shell } from "../app/state/shell";
import type { TranscriptRow } from "../controller";
import { emit } from "../instrumentation/signal_emitter";
import {
  FindClosedCause,
  FindOpenedScope,
  FindScopeSetScope,
  FindSteppedDirection,
  Signal,
} from "../vocabulary/signals.gen";

export type FindScope = "transcript" | "stream";

export interface FindState {
  open: boolean;
  q: string;
  scope: FindScope;
  streamMatches: number;
  current: number;
  steps: number;
}

const KEY = "__substrateFind";
const scope = globalThis as unknown as Record<
  string,
  ReturnType<typeof createStore<FindState>> | undefined
>;
export const find =
  scope[KEY] ??
  (scope[KEY] = createStore<FindState>({
    open: false,
    q: "",
    scope: "transcript",
    streamMatches: 0,
    current: 0,
    steps: 0,
  }));

const SCOPE_OF: Record<FindScope, FindOpenedScope> = {
  transcript: FindOpenedScope.TRANSCRIPT,
  stream: FindOpenedScope.STREAM,
};

export function openFind(): void {
  const was = find.getSnapshot();
  if (was.open) return;
  find.set({ open: true, q: "", current: 0 });
  emit(Signal.FIND_OPENED, { scope: SCOPE_OF[was.scope] });
}

export function closeFind(): void {
  const wasOpen = find.getSnapshot().open;
  find.set({ open: false, q: "", current: 0 });
  if (wasOpen) emit(Signal.FIND_CLOSED, { cause: FindClosedCause.ESCAPE });
}

export function setFindQuery(q: string): void {
  const was = find.getSnapshot().q;
  if (q === was) return;
  find.set((state) => ({ q, current: 0, steps: state.steps + 1 }));
  emit(Signal.FIND_QUERY_CHANGED, { length: q.length });
}

export function setFindScope(next: FindScope): void {
  const was = find.getSnapshot().scope;
  find.set({ scope: next });
  if (next !== was)
    emit(Signal.FIND_SCOPE_SET, {
      scope: next === "stream" ? FindScopeSetScope.STREAM : FindScopeSetScope.TRANSCRIPT,
    });
}

export function findQuery(): string {
  const st = find.getSnapshot();
  return st.open ? st.q.trim().toLowerCase() : "";
}

export function matchingLines(rows: readonly TranscriptRow[], query: string): TranscriptRow[] {
  if (!query) return [];
  return rows.filter((row) =>
    String(row.text || "")
      .toLowerCase()
      .includes(query),
  );
}

export function currentIndex(current: number, total: number): number {
  return Math.min(current, total - 1);
}

function step(by: 1 | -1, direction: FindSteppedDirection): void {
  const state = find.getSnapshot();
  if (state.scope !== "transcript") return;
  const rows = shell.getSnapshot().snapshots[chrome.getSnapshot().focusedPane]?.transcript ?? [];
  const total = matchingLines(rows, findQuery()).length;
  if (!total) return;
  const index = (currentIndex(state.current, total) + by + total) % total;
  find.set({ current: index, steps: state.steps + 1 });
  emit(Signal.FIND_STEPPED, { direction, index, total });
}

export function nextMatch(): void {
  step(1, FindSteppedDirection.NEXT);
}

export function previousMatch(): void {
  step(-1, FindSteppedDirection.PREVIOUS);
}
