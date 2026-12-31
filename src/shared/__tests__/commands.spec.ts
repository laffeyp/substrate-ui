// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The one list of commands (src/shared/commands.ts): an entry for each action of the window's keys,
// the list and menu keys apart, and for each menu command.
//
// Run: `npx tsx --test src/shared/__tests__/commands.spec.ts`

import { test } from "node:test";
import assert from "node:assert";
import type { KeyAction } from "../../renderer/window/window_keys";
import { COMMANDS } from "../commands";
import { MENU_COMMANDS } from "../menu_commands";

type ListKind =
  | "records"
  | "picker"
  | "language"
  | "menu"
  | "close-menu"
  | "close-find"
  | "close-dialog"
  | "close-cards"
  | "close-surface";

const KIND_IDS: Record<Exclude<KeyAction["kind"], ListKind>, readonly string[]> = {
  "toggle-meta": ["toggle-meta"],
  "toggle-tools": ["toggle-tools"],
  "toggle-thinking": ["toggle-thinking"],
  split: ["split-right", "split-down"],
  "toggle-find": ["toggle-find"],
  settings: ["settings"],
  "toggle-assays": ["toggle-assays"],
  "toggle-editor": ["toggle-editor"],
  "add-selection": ["add-selection"],
  "editor-find": ["editor-find-query", "editor-find-replace"],
  "editor-search": ["editor-search"],
  "tree-find": ["tree-find"],
  "quick-open": ["quick-open"],
  "fold-editor": ["fold-editor-left", "fold-editor-right", "fold-editor-bottom"],
  "editor-split": ["editor-split-right", "editor-split-down"],
  "reveal-rate": [
    "reveal-rate-up-reply",
    "reveal-rate-down-reply",
    "reveal-rate-up-thinking",
    "reveal-rate-down-thinking",
  ],
  "reveal-flow": ["reveal-flow-hold", "reveal-flow-head"],
  interrupt: ["interrupt-hard", "interrupt-soft"],
  "focus-pane": [1, 2, 3, 4, 5, 6, 7, 8].map((pane) => `pane-${pane}`),
  "command-palette": ["command-palette"],
};

const ACCELERATOR = /^(CmdOrCtrl|Shift|Alt|Ctrl)(\+(CmdOrCtrl|Shift|Alt|Ctrl))*\+.+$/;

const entries = (id: string): number => COMMANDS.filter((command) => command.id === id).length;

void test("each action of the window's keys has exactly one entry", () => {
  for (const id of Object.values(KIND_IDS).flat()) assert.strictEqual(entries(id), 1, id);
});

void test("each menu command has exactly one entry", () => {
  for (const id of MENU_COMMANDS) assert.strictEqual(entries(id), 1, id);
});

void test("no two entries share an id", () => {
  const ids = COMMANDS.map((command) => command.id);
  assert.deepStrictEqual(
    ids.filter((id, at) => ids.indexOf(id) !== at),
    [],
  );
});

void test("each accelerator parses, or is a bare Escape", () => {
  for (const { id, accelerator } of COMMANDS)
    if (accelerator !== null && accelerator !== "Escape")
      assert.match(accelerator, ACCELERATOR, id);
});
