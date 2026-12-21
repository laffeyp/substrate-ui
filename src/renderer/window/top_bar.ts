// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the top bar shows, and what its controls do (sprint 228; plan
// PLAN-2026-11-04-shell-to-react-r5.md, B3).
//
// The bar shows the focused pane: its status dot, its name, its driver and workspace chips and
// their cards, and the page and view buttons. App owns the panes, the open page and the view, so it
// computes these fields after each render and writes them here, with the actions the bar's controls
// call. The bar (src/renderer/window/TopBar.tsx) draws them.
//
// The top bar's workspace card (sprint 232; plan PLAN-2026-11-04-shell-to-react-r5.md, B3, F328).
//
// The card of the dc-runtime template (`web/reveal.html` at `d4322e1`) fell back to
// `~/.substrate/sandbox` and `sandbox` for any pane without a folder: an unbound pane, and a pane
// on the default per-session sandbox, whose folder the server mints. Its branch line showed the
// folder's path, or for a git folder `substrate/<pane name>`, a branch no session has (F339:
// sessions get no worktree, UI sprint 154). The card names the folder the server reports for the
// session, else the folder the pane was bound to; a pane with neither says so.
//
// Sprint 334: the shape reads as the pane's own shape and the branch line is back, as the template
// drew them (a git folder reads "worktree" and its branch `substrate/<pane name>`; any other pane's
// branch is its folder). Sprints 232 and 276 had read a git folder's shape as "git" and dropped the
// branch line, which a refactor may not do (BLACKBOARD, 2026-11-05 failure entry).

import { createStore } from "../surface/store";

export interface TopBarState {
  dotBg: string;
  dot: string;
  crumb: string;
  editing: boolean;
  nameVal: string;
  showChips: boolean;
  showDriverChip: boolean;
  driverName: string;
  modelCardOpen: boolean;
  model: string;
  modelVersion: string;
  guidance: string;
  length: string;
  tone: string;
  wsLabel: string;
  wsCardOpen: boolean;
  workspace: string;
  shape: string;
  branch: string;
  escHint: string;
  recordsColor: string;
  studioColor: string;
  revealLabel: string;
  revealColor: string;
  revealBg: string;
}

export interface TopBarActions {
  startEdit(): void;
  finishEdit(name: string | null): void;
  toggleModelCard(): void;
  toggleWsCard(): void;
  openRecords(): void;
  openStudio(): void;
  toggleReveal(): void;
}

const INITIAL: TopBarState = {
  dotBg: "transparent",
  dot: "#4a4e55",
  crumb: "",
  editing: false,
  nameVal: "",
  showChips: true,
  showDriverChip: false,
  driverName: "",
  modelCardOpen: false,
  model: "—",
  modelVersion: "default",
  guidance: "auto",
  length: "",
  tone: "",
  wsLabel: "⌥ —",
  wsCardOpen: false,
  workspace: "",
  shape: "",
  branch: "",
  escHint: "",
  recordsColor: "#9aa0a8",
  studioColor: "#9aa0a8",
  revealLabel: "meta",
  revealColor: "#9aa0a8",
  revealBg: "#3d434c",
};

const NO_ACTIONS: TopBarActions = {
  startEdit() {},
  finishEdit() {},
  toggleModelCard() {},
  toggleWsCard() {},
  openRecords() {},
  openStudio() {},
  toggleReveal() {},
};

interface Shared {
  store: ReturnType<typeof createStore<TopBarState>>;
  actions: { current: TopBarActions };
}
const KEY = "__substrateTopBar";
const scope = globalThis as unknown as Record<string, Shared | undefined>;
const shared: Shared =
  scope[KEY] ??
  (scope[KEY] = { store: createStore<TopBarState>(INITIAL), actions: { current: NO_ACTIONS } });

export const topBar = shared.store;

export function setTopBarActions(actions: TopBarActions): () => void {
  shared.actions.current = actions;
  return () => {
    if (shared.actions.current === actions) shared.actions.current = NO_ACTIONS;
  };
}

export function topBarActions(): TopBarActions {
  return shared.actions.current;
}

export interface WorkspaceCardInput {
  unbound: boolean;
  ws: string;
  shape: string;
  name: string;
  workspacePath: string | null;
}

export interface WorkspaceCardText {
  workspace: string;
  shape: string;
  branch: string;
}

const home = (path: string) => path.replace(/^\/Users\/[^/]+/, "~");

export function workspaceCard(input: WorkspaceCardInput): WorkspaceCardText {
  const branch =
    input.shape === "worktree" ? "substrate/" + (input.name || "main") : input.ws || "";
  if (input.unbound) return { workspace: "none yet — pick one in the pane", shape: "—", branch };
  const workspace = input.workspacePath
    ? home(input.workspacePath)
    : input.ws
      ? input.ws
      : input.shape === "isolated"
        ? "fresh per-session sandbox"
        : "—";
  return { workspace, shape: input.shape || "—", branch };
}
