// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Which items of the menu are enabled and ticked for a window's state (src/shared/menu_state.ts),
// for every entry of the list of commands.
//
// Run: `npx tsx --test src/shared/__tests__/menu_state.spec.ts`

import { test } from "node:test";
import assert from "node:assert";
import { COMMANDS } from "../commands";
import { isChecked, isEnabled, NO_MENU_STATE, type MenuState } from "../menu_state";

const ALWAYS = [
  "settings",
  "new-window",
  "open",
  "close-pane",
  "close-window",
  "undo",
  "redo",
  "toggle-find",
  "toggle-meta",
  "toggle-editor",
  "toggle-assays",
  "toggle-tools",
  "toggle-thinking",
  "website",
  "command-palette",
  "keyboard-shortcuts",
];

const OUTSIDE_EDITOR = [
  "reveal-flow-hold",
  "reveal-flow-head",
  "reveal-rate-up-reply",
  "reveal-rate-down-reply",
  "reveal-rate-up-thinking",
  "reveal-rate-down-thinking",
  "split-right",
  "split-down",
];

const EDITOR = [
  "save",
  "editor-find-query",
  "editor-find-replace",
  "editor-search",
  "fold-editor-left",
  "fold-editor-right",
  "fold-editor-bottom",
  "editor-dock",
  "editor-swap",
  "editor-focus",
  "quick-open",
  "editor-split-right",
  "editor-split-down",
];

const SESSION = ["session-model", "session-thinking", "session-rename", "session-end"];
const RUNNING = ["interrupt-hard", "interrupt-soft"];
const NO_ACTION_YET: string[] = [];
const PANES = (count: number): string[] =>
  Array.from({ length: count }, (_, at) => `pane-${at + 1}`);

const state = (change: Partial<MenuState>): MenuState => ({ ...NO_MENU_STATE, ...change });
const editor = (focus: MenuState["focus"]): MenuState =>
  state({ view: "editor", focus, session: true });

const STATES: [string, MenuState, string[]][] = [
  ["no window", NO_MENU_STATE, [...ALWAYS, ...OUTSIDE_EDITOR]],
  ["a window at its picker", state({ panes: 1 }), [...ALWAYS, ...OUTSIDE_EDITOR, ...PANES(1)]],
  ["three panes", state({ panes: 3 }), [...ALWAYS, ...OUTSIDE_EDITOR, ...PANES(3)]],
  ["eight panes", state({ panes: 8 }), [...ALWAYS, ...OUTSIDE_EDITOR, ...PANES(8)]],
  ["a session at rest", state({ session: true }), [...ALWAYS, ...OUTSIDE_EDITOR, ...SESSION]],
  [
    "a running turn",
    state({ session: true, running: true }),
    [...ALWAYS, ...OUTSIDE_EDITOR, ...SESSION, ...RUNNING],
  ],
  [
    "a page over a running turn",
    state({ session: true, running: true, page: true }),
    [...ALWAYS, ...OUTSIDE_EDITOR],
  ],
  ["the editor's tree", editor("tree"), [...ALWAYS, ...EDITOR, ...SESSION, "tree-find"]],
  ["the editor's code", editor("code"), [...ALWAYS, ...EDITOR, ...SESSION, "add-selection"]],
  ["the editor's terminal", editor("terminal"), [...ALWAYS, ...EDITOR, ...SESSION]],
];

void test("each state enables its entries and no other", () => {
  for (const [name, given, wanted] of STATES)
    assert.deepStrictEqual(
      COMMANDS.filter((command) => isEnabled(command, given))
        .map((command) => command.id)
        .sort(),
      [...wanted].sort(),
      name,
    );
});

void test("every entry is enabled in some state, but those with no action yet", () => {
  const never = COMMANDS.filter((command) =>
    STATES.every(([, given]) => !isEnabled(command, given)),
  ).map((command) => command.id);
  assert.deepStrictEqual(never.sort(), [...NO_ACTION_YET].sort());
});

const TICKS: Record<string, Partial<MenuState>> = {
  "toggle-meta": { meta: true },
  "toggle-editor": { view: "editor" },
  "toggle-assays": { assays: true },
  "toggle-tools": { toolOutput: true },
  "toggle-thinking": { thinking: true },
};

void test("a show or hide item is ticked by its own state; no other entry has a tick", () => {
  for (const { id } of COMMANDS) {
    assert.strictEqual(isChecked(id, NO_MENU_STATE), id in TICKS ? false : null, id);
    for (const [ticked, change] of Object.entries(TICKS))
      assert.strictEqual(
        isChecked(id, state(change)),
        id in TICKS ? id === ticked : null,
        `${id} with ${ticked} on`,
      );
  }
});
