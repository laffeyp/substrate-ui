// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's state as the menu reads it: the window sends it to the main process, which enables
// each item by its entry's `when` and ticks the show and hide items.

import type { Command } from "./commands";

const VIEWS = ["panes", "editor"] as const;
const FOCUSES = ["tree", "code", "terminal"] as const;
const FLAGS = ["session", "running", "page", "meta", "assays", "toolOutput", "thinking"] as const;

export type MenuState = {
  view: (typeof VIEWS)[number];
  focus: (typeof FOCUSES)[number] | null;
  panes: number;
} & Record<(typeof FLAGS)[number], boolean>;

export const NO_MENU_STATE: MenuState = {
  view: "panes",
  focus: null,
  panes: 0,
  session: false,
  running: false,
  page: false,
  meta: false,
  assays: false,
  toolOutput: false,
  thinking: false,
};

const WHEN: Record<Command["when"], (state: MenuState, command: Command) => boolean> = {
  always: () => true,
  editor: (state) => state.view === "editor",
  "editor-code": (state) => state.view === "editor" && state.focus === "code",
  "editor-tree": (state) => state.view === "editor" && state.focus === "tree",
  "outside-editor": (state) => state.view !== "editor",
  session: (state) => state.session && !state.page,
  running: (state) => state.running && !state.page,
  pane: (state, command) => Number(command.id.slice("pane-".length)) <= state.panes,
  never: () => false,
};

const TICKS: Partial<Record<string, (state: MenuState) => boolean>> = {
  "toggle-meta": (state) => state.meta,
  "toggle-editor": (state) => state.view === "editor",
  "toggle-assays": (state) => state.assays,
  "toggle-tools": (state) => state.toolOutput,
  "toggle-thinking": (state) => state.thinking,
};

export const isEnabled = (command: Command, state: MenuState): boolean =>
  WHEN[command.when](state, command);

export const isChecked = (id: string, state: MenuState): boolean | null =>
  TICKS[id]?.(state) ?? null;

export function isMenuState(value: unknown): value is MenuState {
  if (typeof value !== "object" || value === null) return false;
  const given = value as Record<string, unknown>;
  return (
    (VIEWS as readonly unknown[]).includes(given.view) &&
    (given.focus === null || (FOCUSES as readonly unknown[]).includes(given.focus)) &&
    Number.isInteger(given.panes) &&
    FLAGS.every((flag) => typeof given[flag] === "boolean")
  );
}
