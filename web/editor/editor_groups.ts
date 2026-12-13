// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's groups (sprint 504; roadmap 2026-11-14-editor-features r4 E6; the Architect,
// 2026-11-14: "splitting editor panes … command D and command shift D … you probably only really
// want to allow … three horizontal, three vertical … although the system should support
// everything"). A group is a cell of the pane grid's own layout (surface/tiling.ts, the same split
// and close rules), holding its own tabs. A split is refused when a line across the centre, or down
// it, would cross more than three groups.

import { createStore } from "../surface/store";
import type { Store } from "../surface/store";
import {
  SINGLE,
  closePane,
  splitPane,
  type Cell,
  type Grid,
  type SplitDir,
} from "../surface/tiling";
import {
  editorFor,
  editorStores,
  initialEditorState,
  notifyShownEditor,
  type EditorState,
} from "./editor_pane_state";

export const MAX_GROUPS_ACROSS = 3;
export const MAX_GROUPS_DOWN = 3;

/** The most groups a vertical line (across: false) or a horizontal line (across: true) crosses. */
export function crossed(grid: Grid, cells: readonly Cell[], across: boolean): number {
  const tracks = across ? grid.rows : grid.cols;
  let most = 0;
  for (let t = 1; t <= tracks; t++) {
    const n = cells.filter((c) =>
      across ? c.row <= t && t < c.row + c.rh : c.col <= t && t < c.col + c.cw,
    ).length;
    most = Math.max(most, n);
  }
  return most;
}

/** The layout after `focused` splits, or null past three across or three down. */
export function splitGroup(
  grid: Grid,
  cells: readonly Cell[],
  focused: number,
  dir: SplitDir,
  id: number,
): { grid: Grid; cells: Cell[] } | null {
  const out = splitPane(grid, cells, focused, dir, { id }, MAX_GROUPS_ACROSS * MAX_GROUPS_DOWN);
  if (!out) return null;
  if (
    crossed(out.grid, out.panes, true) > MAX_GROUPS_ACROSS ||
    crossed(out.grid, out.panes, false) > MAX_GROUPS_DOWN
  )
    return null;
  return { grid: out.grid, cells: out.panes };
}

/** The layout after `gone` closes, and the group that takes the focus; null for the last group. */
export function closeGroup(
  grid: Grid,
  cells: readonly Cell[],
  gone: number,
): { grid: Grid; cells: Cell[]; focused: number } | null {
  const out = closePane(grid, cells, gone);
  return out ? { grid: out.grid, cells: out.panes, focused: out.focused } : null;
}

// Sprint 504: the editor's groups. A pane's editor holds one group or more, laid out as the pane
// grid lays out panes (`splitGroup`, `closeGroup`). The fields in GROUP_FIELDS belong to a group;
// every other field to the pane. `editorFor(paneId)` is the pane's store, and its group fields are
// the focused group's, so the tree, quick open, the inspector, search and save-before-send act on
// the focused group as they acted on the one editor before. Each other group keeps its own fields
// in its own store; `groupEditor(paneId, group)` is a store for one group (its own fields over the
// pane's), stable for the group's life, so a closure kept by a group's code view writes to that
// group whether or not it has the focus. `focusGroup` swaps the fields.

export const GROUP_FIELDS = [
  "tabs",
  "active",
  "rendered",
  "file",
  "bytesCaret",
  "language",
  "hunks",
  "bufferHunks",
  "outline",
  "caretLine",
  "caretCol",
  "mode",
  "vsBase",
  "conflict",
  "findCount",
  "jump",
  "focusOnOpen",
] as const;
type GroupKey = (typeof GROUP_FIELDS)[number];
type GroupFields = Pick<EditorState, GroupKey>;
const pickGroup = (st: EditorState): GroupFields =>
  Object.fromEntries(GROUP_FIELDS.map((k) => [k, st[k]])) as unknown as GroupFields;
const isGroupKey = (k: string) => (GROUP_FIELDS as readonly string[]).includes(k);

export interface GroupLayout {
  grid: Grid;
  cells: Cell[];
  focused: number;
  nextId: number;
}
type PaneGroups = {
  layout: Store<GroupLayout>;
  own: Map<number, Store<GroupFields>>;
  facades: Map<number, Store<EditorState>>;
};

function groupMap(): Map<number, PaneGroups> {
  return (editorStores.groups ??= new Map()) as Map<number, PaneGroups>;
}

function groupsOf(paneId: number): PaneGroups {
  let pg = groupMap().get(paneId);
  if (!pg) {
    pg = {
      layout: createStore<GroupLayout>({
        grid: SINGLE,
        cells: [{ id: 1, col: 1, row: 1, cw: 1, rh: 1 }],
        focused: 1,
        nextId: 2,
      }),
      own: new Map(),
      facades: new Map(),
    };
    // Listeners of `editor` (App's EDITOR_DRAWN) hear the shown pane's groups change.
    pg.layout.subscribe(() => notifyShownEditor(paneId));
    groupMap().set(paneId, pg);
  }
  return pg;
}

function ownOf(pg: PaneGroups, group: number): Store<GroupFields> {
  let made = pg.own.get(group);
  if (!made) {
    made = createStore<GroupFields>(pickGroup(initialEditorState()));
    pg.own.set(group, made);
  }
  return made;
}

/** The pane's group layout, for drawing it. */
export function groupLayout(paneId: number): Store<GroupLayout> {
  return groupsOf(paneId).layout;
}

/** One group's editor: its own fields over the pane's; the pane's store itself while the group has
 * the focus. */
export function groupEditor(paneId: number, group: number): Store<EditorState> {
  const pg = groupsOf(paneId);
  const had = pg.facades.get(group);
  if (had) return had;
  const focused = () => pg.layout.getSnapshot().focused === group;
  let cache: { p: EditorState; own: GroupFields; v: EditorState } | null = null;
  const facade: Store<EditorState> = {
    getSnapshot: () => {
      const p = editorFor(paneId).getSnapshot();
      if (focused()) return p;
      const own = ownOf(pg, group).getSnapshot();
      if (cache && cache.p === p && cache.own === own) return cache.v;
      cache = { p, own, v: { ...p, ...own } };
      return cache.v;
    },
    set: (patch) => {
      if (focused()) {
        editorFor(paneId).set(patch);
        return;
      }
      const next = typeof patch === "function" ? patch(facade.getSnapshot()) : patch;
      const mine: Record<string, unknown> = {},
        rest: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(next)) (isGroupKey(k) ? mine : rest)[k] = v;
      if (Object.keys(mine).length) ownOf(pg, group).set(mine as Partial<GroupFields>);
      if (Object.keys(rest).length) editorFor(paneId).set(rest as Partial<EditorState>);
    },
    subscribe: (listener) => {
      const offs = [
        editorFor(paneId).subscribe(listener),
        ownOf(pg, group).subscribe(listener),
        pg.layout.subscribe(listener),
      ];
      return () => {
        for (const off of offs) off();
      };
    },
  };
  pg.facades.set(group, facade);
  return facade;
}

/** Gives `group` the focus: the focused group's fields go to its own store, and `group`'s come into
 * the pane's. */
export function focusGroup(paneId: number, group: number): void {
  const pg = groupsOf(paneId),
    lay = pg.layout.getSnapshot();
  if (lay.focused === group || !lay.cells.some((c) => c.id === group)) return;
  const pane = editorFor(paneId);
  ownOf(pg, lay.focused).set(pickGroup(pane.getSnapshot()));
  pg.layout.set({ focused: group });
  pane.set(ownOf(pg, group).getSnapshot());
}

/** Splits the focused group; the new group opens empty and takes the focus. Null past three across
 * or down. */
export function splitEditorGroup(
  paneId: number,
  dir: "right" | "down",
): { group: number; groups: number } | null {
  const pg = groupsOf(paneId),
    lay = pg.layout.getSnapshot();
  const out = splitGroup(lay.grid, lay.cells, lay.focused, dir, lay.nextId);
  if (!out) return null;
  const group = lay.nextId;
  pg.own.set(group, createStore<GroupFields>(pickGroup(initialEditorState())));
  pg.layout.set({ grid: out.grid, cells: out.cells, nextId: group + 1 });
  focusGroup(paneId, group);
  return { group, groups: out.cells.length };
}

/** Closes `group`; its space goes to a neighbour. False for the last group. */
export function closeEditorGroup(paneId: number, group: number): boolean {
  const pg = groupsOf(paneId),
    lay = pg.layout.getSnapshot();
  const out = closeGroup(lay.grid, lay.cells, group);
  if (!out) return false;
  if (lay.focused === group) {
    pg.layout.set({ grid: out.grid, cells: out.cells, focused: out.focused });
    editorFor(paneId).set(ownOf(pg, out.focused).getSnapshot());
  } else {
    pg.layout.set({ grid: out.grid, cells: out.cells });
  }
  pg.own.delete(group);
  pg.facades.delete(group);
  return true;
}

/** The group whose tabs hold `rel`, or null. */
export function groupHolding(paneId: number, rel: string): number | null {
  const pg = groupsOf(paneId),
    lay = pg.layout.getSnapshot();
  for (const c of lay.cells) {
    const tabs =
      c.id === lay.focused
        ? editorFor(paneId).getSnapshot().tabs
        : ownOf(pg, c.id).getSnapshot().tabs;
    if (tabs.includes(rel)) return c.id;
  }
  return null;
}
