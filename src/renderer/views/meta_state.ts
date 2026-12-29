// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The meta view's own state (sprint 313; plan PLAN-2026-11-04-shell-to-react-r5.md, D7): the lens
// on show, the stream's direction and level, the selected seq, and the split between the transcript
// and the machinery. Moved from DCLogic's state (`mode`, `dir`, `level`, `sel`, `revealL`). The
// meta view (src/renderer/views/MetaView.tsx) and its lenses read and write it; App reads it for
// the language keys and the transcript column's width, and writes it when `/language` opens the
// lens. `open` holds the stream's delta groups opened, by pane and the group's first seq
// (P-0.88-STREAM-DELTAS-GROUPED).

import { createStore } from "../surface/store";
import { emit } from "../instrumentation/signal_emitter";
import {
  LensChangedLens,
  SeqSelectedHow,
  Signal,
  StreamDirectionSetDirection,
  StreamLevelSetLevel,
  StreamGroupToggledKind,
} from "../vocabulary/signals.gen";
import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";

export const GraphMode = {
  Stream: "stream",
  Scene: "scene",
  Structure: "structure",
  IO: "io",
  Language: "language",
} as const;

export const RevealLevel = {
  All: "all",
  App: "app",
} as const;

export const GraphDirection = {
  Down: "down",
  Side: "side",
} as const;

export type MetaMode = (typeof GraphMode)[keyof typeof GraphMode];
export type MetaDir = (typeof GraphDirection)[keyof typeof GraphDirection];
export type MetaLevel = (typeof RevealLevel)[keyof typeof RevealLevel];

export interface MetaState {
  mode: MetaMode;
  dir: MetaDir;
  level: MetaLevel;
  sel: number | null;
  split: number;
  open: ReadonlySet<string>;
}

export const SPLIT_MIN = 0.5;
export const SPLIT_MAX = 3;

const KEY = "__substrateMeta";
const scope = globalThis as unknown as Record<
  string,
  ReturnType<typeof createStore<MetaState>> | undefined
>;
export const meta =
  scope[KEY] ??
  (scope[KEY] = createStore<MetaState>({
    mode: GraphMode.Stream,
    dir: GraphDirection.Down,
    level: RevealLevel.All,
    sel: null,
    split: 1.15,
    open: new Set<string>(),
  }));

const LENS_OF: Record<MetaMode, LensChangedLens> = {
  [GraphMode.Stream]: LensChangedLens.STREAM,
  [GraphMode.Structure]: LensChangedLens.STRUCTURE,
  [GraphMode.Language]: LensChangedLens.LANGUAGE,
  [GraphMode.Scene]: LensChangedLens.SCENE,
  [GraphMode.IO]: LensChangedLens.IO,
};

export function setMode(mode: MetaMode, paneId: number, sessionId: string | null): void {
  const was = meta.getSnapshot().mode;
  meta.set(mode === GraphMode.Stream ? { mode } : { mode, dir: GraphDirection.Down });
  if (mode !== was)
    emit(
      Signal.LENS_CHANGED,
      { lens: LENS_OF[mode], ...(sessionId ? { session_id: sessionId } : {}) },
      { pane_id: paneId },
    );
}

const DIRECTION_OF: Record<MetaDir, StreamDirectionSetDirection> = {
  [GraphDirection.Down]: StreamDirectionSetDirection.DOWN,
  [GraphDirection.Side]: StreamDirectionSetDirection.SIDE,
};
const LEVEL_OF: Record<MetaLevel, StreamLevelSetLevel> = {
  [RevealLevel.All]: StreamLevelSetLevel.ALL,
  [RevealLevel.App]: StreamLevelSetLevel.APP,
};

export function setDir(dir: MetaDir, paneId: number): void {
  const was = meta.getSnapshot().dir;
  meta.set({ dir });
  if (dir !== was)
    emit(Signal.STREAM_DIRECTION_SET, { direction: DIRECTION_OF[dir] }, { pane_id: paneId });
}

export function setLevel(level: MetaLevel, paneId: number): void {
  const was = meta.getSnapshot().level;
  meta.set({ level });
  if (level !== was) emit(Signal.STREAM_LEVEL_SET, { level: LEVEL_OF[level] }, { pane_id: paneId });
}

const DELTA_KIND_OF: Readonly<Record<string, StreamGroupToggledKind>> = {
  [EnvelopeKind.ModelThinking]: StreamGroupToggledKind.MODEL_THINKING,
  [EnvelopeKind.ModelReplyFragment]: StreamGroupToggledKind.MODEL_REPLY_FRAGMENT,
  [EnvelopeKind.ToolProgress]: StreamGroupToggledKind.TOOL_PROGRESS,
  [EnvelopeKind.PromptFragment]: StreamGroupToggledKind.PROMPT_FRAGMENT,
};

export function groupKey(paneId: number, head: number): string {
  return `${paneId}:${head}`;
}

function setGroup(head: number, kind: string, paneId: number, open: boolean): void {
  const key = groupKey(paneId, head);
  const was = meta.getSnapshot().open;
  if (was.has(key) === open) return;
  const next = new Set(was);
  if (open) next.add(key);
  else next.delete(key);
  meta.set({ open: next });
  const deltaKind = DELTA_KIND_OF[kind];
  if (deltaKind) emit(Signal.STREAM_GROUP_TOGGLED, { kind: deltaKind, open }, { pane_id: paneId });
}

export function toggleGroup(head: number, kind: string, paneId: number): void {
  setGroup(head, kind, paneId, !meta.getSnapshot().open.has(groupKey(paneId, head)));
}

export function openGroup(head: number, kind: string, paneId: number): void {
  setGroup(head, kind, paneId, true);
}

function setSel(sel: number | null, paneId: number, how: SeqSelectedHow): void {
  const was = meta.getSnapshot().sel;
  meta.set({ sel });
  if (sel !== was) emit(Signal.SEQ_SELECTED, { seq: sel, how }, { pane_id: paneId });
}

export function pickSeq(
  seq: number,
  paneId: number,
  how: SeqSelectedHow.STREAM_ROW | SeqSelectedHow.SIDE_GRAPH,
): void {
  setSel(meta.getSnapshot().sel === seq ? null : seq, paneId, how);
}

export function selectSeqFromEditor(seq: number, paneId: number): void {
  setSel(seq, paneId, SeqSelectedHow.EDITOR_ACTIVITY);
}

export function selectSeq(
  seq: number | null,
  paneId: number,
  how: SeqSelectedHow.LANGUAGE_ROW | SeqSelectedHow.LANGUAGE_KEY | SeqSelectedHow.LANGUAGE_OPEN,
): void {
  setSel(seq, paneId, how);
}

export function splitAfterDrag(split: number, dx: number, winW: number): number {
  const next = split + (dx / Math.max(300, winW)) * (split + 1);
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, next));
}

export function dragSplit(dx: number, winW: number): void {
  meta.set((s) => ({ split: splitAfterDrag(s.split, dx, winW) }));
}
