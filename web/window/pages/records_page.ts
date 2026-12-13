// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The records page's state and actions (sprint 237; plan PLAN-2026-11-04-shell-to-react-r5.md, B4).
//
// Which workspaces are open, the pages of sessions fetched for each, the lit row, and whether the
// folder picker is up. The rows themselves are derived below from this and
// the focused pane's snapshot. Opening a session binds the focused pane and closes the page; App
// owns the panes, so it registers that action here.
//
// The records page's rows (sprint 235; plan PLAN-2026-11-04-shell-to-react-r5.md, B4). Moved from
// reveal_component.ts's records block unchanged, as data, without the handlers it built inline.
//
// One group per workspace the server lists, scratch folders left out; each group's count is the
// sessions the server has listed in it, or its paged total once opened. An open group lists the
// sessions fetched for it, in pages of 50. `flat` is the same rows in the order the keys walk them:
// a group, then its open sessions.

import type { SessionRow, WorkspaceRow } from "../../controller";
import { sessionStatusLook } from "../session_status_look";
import { createStore } from "../../surface/store";
import { treeKey } from "../tree_keys";
import { chrome } from "../../app/state/chrome";
import { shell } from "../../app/state/shell";

export const PAGE = 50;

export interface Paged {
  rows: SessionRow[];
  total: number;
}

export interface RecordsInput {
  workspaces: readonly WorkspaceRow[];
  liveSessions: readonly SessionRow[];
  pagedByWs: Readonly<Record<string, Paged>>;
  expandedWs: Readonly<Record<string, boolean>>;
  sel: number;
  now: number;
}

export interface SessionLine {
  row: SessionRow;
  name: string;
  driver: string;
  statusLabel: string;
  dotColor: string;
  idShort: string;
  when: string;
  lit: boolean;
}

export interface WorkspaceGroup {
  path: string;
  shapeLabel: string;
  countLabel: string;
  expanded: boolean;
  lit: boolean;
  sessions: SessionLine[];
  hasMore: boolean;
  remainingLabel: string;
}

export type FlatRow =
  | { kind: "workspace"; path: string; expanded: boolean; parent: null }
  | { kind: "session"; row: SessionRow; parent: number };

export interface Records {
  groups: WorkspaceGroup[];
  flat: FlatRow[];
}

export function isScratchPath(path: string): boolean {
  return (
    /\.substrate\/sessions\/[^/]+\/workspace$/.test(path) ||
    /^\/var\/folders\//.test(path) ||
    /^\/tmp\//.test(path) ||
    /substrate-walkthrough-/.test(path) ||
    /substrate-harness-/.test(path)
  );
}

export function relTime(unixSeconds: number, now: number): string {
  if (!unixSeconds || typeof unixSeconds !== "number") return "";
  const seconds = Math.max(0, Math.floor(now) - unixSeconds);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

const SANDBOXES = "__PER_SESSION_SANDBOXES__";
const PER_SESSION = /\.substrate\/sessions\/[^/]+\/workspace$/;

function shapeLabel(shape: string): string {
  if (shape === "worktree") return "git";
  if (shape === "sandbox") return "sandbox";
  if (shape === "per-session-sandboxes") return "per-session sandboxes · substrate-managed";
  return shape;
}

export function records(input: RecordsInput): Records {
  const counts = new Map<string, number>();
  for (const row of input.liveSessions) {
    const raw = row.workspacePath || "(unknown)";
    const key = PER_SESSION.test(raw) ? SANDBOXES : raw;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const groups: WorkspaceGroup[] = [];
  const flat: FlatRow[] = [];
  for (const ws of input.workspaces.filter((row) => !isScratchPath(row.path))) {
    const countKey = ws.shape === "per-session-sandboxes" ? SANDBOXES : ws.path;
    const paged = input.pagedByWs[ws.path];
    const expanded = !!input.expandedWs[ws.path];
    const total = paged ? paged.total : (counts.get(countKey) ?? 0);
    const at = flat.length;
    flat.push({ kind: "workspace", path: ws.path, expanded, parent: null });
    const sessions = (expanded && paged ? paged.rows : []).map((row): SessionLine => {
      const look = sessionStatusLook(row.status);
      const lit = flat.length === input.sel;
      flat.push({ kind: "session", row, parent: at });
      return {
        row,
        name: row.name || (row.sessionId || "").slice(0, 12),
        driver: row.driver || "?",
        statusLabel: look.label,
        dotColor: look.dot,
        idShort: (row.sessionId || "").slice(0, 12),
        when: relTime(row.createdAt, input.now),
        lit,
      };
    });
    groups.push({
      path: ws.path,
      shapeLabel: shapeLabel(ws.shape),
      countLabel: total === 1 ? "1 session" : `${total} sessions`,
      expanded,
      lit: at === input.sel,
      sessions,
      hasMore: !!(expanded && paged && paged.rows.length < paged.total),
      remainingLabel: paged
        ? `load next ${Math.min(PAGE, Math.max(0, paged.total - paged.rows.length))}`
        : "",
    });
  }
  return { groups, flat };
}

export interface RecordsState {
  expandedWs: Record<string, boolean>;
  pagedByWs: Record<string, Paged>;
  sel: number;
  addWsBusy: boolean;
}

interface Vm {
  loadSessionsByWorkspace?(
    path: string,
    offset: number,
    limit: number,
  ): Promise<{ rows: SessionRow[]; total: number }>;
  addWorkspace?(path: string): Promise<unknown>;
  loadLiveSessions?(): Promise<unknown>;
}
interface Native {
  pickFolder?(): Promise<string | null>;
}

interface Shared {
  store: ReturnType<typeof createStore<RecordsState>>;
  open: { current: (row: SessionRow) => void };
}
const KEY = "__substrateRecords";
const scope = globalThis as unknown as Record<string, Shared | undefined>;
const shared: Shared =
  scope[KEY] ??
  (scope[KEY] = {
    store: createStore<RecordsState>({ expandedWs: {}, pagedByWs: {}, sel: 0, addWsBusy: false }),
    open: { current: () => undefined },
  });

export const recordsState = shared.store;

const vm = () => (window as unknown as { __vm?: Vm }).__vm;

export function setOpenSession(open: (row: SessionRow) => void): () => void {
  shared.open.current = open;
  return () => {
    if (shared.open.current === open) shared.open.current = () => undefined;
  };
}

export function openSession(row: SessionRow): void {
  shared.open.current(row);
}

export function currentRecords(now = Date.now() / 1000): Records {
  const snap = shell.getSnapshot().snapshots[chrome.getSnapshot().focusedPane];
  const st = recordsState.getSnapshot();
  return records({
    workspaces: snap?.recentWorkspaces ?? [],
    liveSessions: snap?.liveSessions ?? [],
    pagedByWs: st.pagedByWs,
    expandedWs: st.expandedWs,
    sel: st.sel,
    now,
  });
}

export function toggleWorkspace(path: string): void {
  const st = recordsState.getSnapshot();
  const opening = !st.expandedWs[path];
  recordsState.set({ expandedWs: { ...st.expandedWs, [path]: opening } });
  const load = vm()?.loadSessionsByWorkspace;
  if (opening && load && !st.pagedByWs[path]) {
    load
      .call(vm(), path, 0, PAGE)
      .then((r) => {
        recordsState.set((s) => ({
          pagedByWs: { ...s.pagedByWs, [path]: { rows: r.rows, total: r.total } },
        }));
      })
      .catch(() => undefined);
  }
}

export function loadMore(path: string): void {
  const load = vm()?.loadSessionsByWorkspace;
  if (!load) return;
  const have = recordsState.getSnapshot().pagedByWs[path]?.rows ?? [];
  load
    .call(vm(), path, have.length, PAGE)
    .then((r) => {
      recordsState.set((s) => {
        const prev = s.pagedByWs[path] ?? { rows: [], total: r.total };
        return {
          pagedByWs: {
            ...s.pagedByWs,
            [path]: { rows: [...prev.rows, ...r.rows], total: r.total },
          },
        };
      });
    })
    .catch(() => undefined);
}

export function canAddWorkspace(): boolean {
  const native = (window as unknown as { native?: Native }).native;
  return !!(native && typeof native.pickFolder === "function");
}

export async function addWorkspace(): Promise<void> {
  const native = (window as unknown as { native?: Native }).native;
  if (!native || typeof native.pickFolder !== "function") return;
  recordsState.set({ addWsBusy: true });
  try {
    const picked = await native.pickFolder();
    const v = vm();
    if (picked && v && typeof v.addWorkspace === "function") {
      await v.addWorkspace(picked);
      if (typeof v.loadLiveSessions === "function") v.loadLiveSessions().catch(() => undefined);
    }
  } finally {
    recordsState.set({ addWsBusy: false });
  }
}

export function recordsKey(ev: KeyboardEvent): boolean {
  const { flat } = currentRecords();
  if (!flat.length) return false;
  const cur = Math.max(0, Math.min(recordsState.getSnapshot().sel, flat.length - 1));
  const step = treeKey(
    flat.map((f) => ({
      expandable: f.kind === "workspace",
      expanded: f.kind === "workspace" && f.expanded,
      parent: f.parent,
    })),
    cur,
    ev,
  );
  if (!step) return false;
  ev.preventDefault();
  const light = (i: number) => {
    recordsState.set({ sel: i });
    setTimeout(() => {
      document.querySelector('[data-records-lit="1"]')?.scrollIntoView({ block: "nearest" });
    }, 0);
  };
  const pathAt = (i: number) => {
    const f = flat[i];
    return f.kind === "workspace" ? f.path : null;
  };
  if ("move" in step) light(step.move);
  else if ("toggle" in step) {
    const p = pathAt(step.toggle);
    if (p) toggleWorkspace(p);
  } else if ("fold" in step) {
    light(step.fold);
    const p = pathAt(step.fold);
    if (p) toggleWorkspace(p);
  } else {
    const f = flat[step.pick];
    if (f.kind === "workspace") toggleWorkspace(f.path);
    else openSession(f.row);
  }
  return true;
}
