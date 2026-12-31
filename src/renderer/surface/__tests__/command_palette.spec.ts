// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The command palette's rows and keys (src/renderer/surface/command_palette.ts): typing narrows the
// list to rows whose "menu title" holds the typed words, case ignored, and an accelerator reads as
// macOS symbols.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { COMMANDS } from "../../../shared/commands";
import { keySymbols, MENU_NAMES, paletteRows } from "../command_palette";

const ids = (typed: string): string[] => paletteRows(COMMANDS, typed).map((command) => command.id);

void test("an accelerator reads as macOS symbols, the modifiers in the system's order", () => {
  const wanted: [string, string][] = [
    ["CmdOrCtrl+Shift+E", "⇧⌘E"],
    ["Shift+CmdOrCtrl+Z", "⇧⌘Z"],
    ["CmdOrCtrl+Alt+F", "⌥⌘F"],
    ["Alt+A", "⌥A"],
    ["Ctrl+CmdOrCtrl+F", "⌃⌘F"],
    ["CmdOrCtrl+,", "⌘,"],
    ["CmdOrCtrl+Plus", "⌘+"],
    ["CmdOrCtrl+Shift+[", "⇧⌘["],
    ["Escape", "esc"],
    ["Shift+Escape", "⇧esc"],
  ];
  for (const [accelerator, symbols] of wanted)
    assert.strictEqual(keySymbols(accelerator), symbols, accelerator);
});

void test("typed words narrow the rows to those whose menu and title hold them", () => {
  assert.deepStrictEqual(ids("meta"), ["toggle-meta"]);
  assert.deepStrictEqual(ids("VIEW Meta"), ["toggle-meta"]);
  assert.deepStrictEqual(ids("split right"), ["split-right", "editor-split-right"]);
  assert.deepStrictEqual(ids("go down"), ["split-down", "editor-split-down"]);
  assert.deepStrictEqual(ids("no such command"), []);
});

void test("with nothing typed every row is listed, in the order given", () => {
  const all = COMMANDS.map((command) => command.id).filter((id) => id !== "toggle-find");
  assert.deepStrictEqual(ids(""), all);
  assert.deepStrictEqual(ids("  "), all);
});

void test("two enabled commands of one menu, title and key are one row, the narrower's", () => {
  const rows = (enabled: string[]): string[] =>
    paletteRows(
      COMMANDS.filter((command) => enabled.includes(command.id)),
      "",
    ).map((command) => command.id);
  assert.deepStrictEqual(rows(["toggle-find", "editor-find-query"]), ["editor-find-query"]);
  assert.deepStrictEqual(rows(["toggle-find"]), ["toggle-find"]);
  assert.deepStrictEqual(rows(["editor-find-replace", "tree-find"]), [
    "editor-find-replace",
    "tree-find",
  ]);
});

void test("a row's menu reads as the menu bar names it", () => {
  assert.deepStrictEqual(
    [MENU_NAMES.app, MENU_NAMES.file, MENU_NAMES.view, MENU_NAMES.session],
    ["Substrate", "File", "View", "Session"],
  );
});
