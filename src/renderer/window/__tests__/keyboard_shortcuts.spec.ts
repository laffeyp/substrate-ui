// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The groups of the Keyboard Shortcuts page (src/renderer/window/KeyboardShortcutsDialog.tsx):
// under each menu one row for each title and key of its commands and of Electron's role items, then
// every group of the boxes' keys.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { BOX_KEYS, COMMANDS, ROLE_KEYS } from "../../../shared/commands";
import { keySymbols, MENU_NAMES } from "../../surface/command_palette";
import { shortcutGroups } from "../KeyboardShortcutsDialog";

const BOX_GROUPS = [
  "the input bar",
  "find in the transcript",
  "Quick Open",
  "the picker",
  "the session",
  "the code editor",
  "find in file",
  "the top-bar rename",
  "the bytes view",
  "workspace search",
  "the records page",
  "the language view",
];
const ROLE_ROWS = [
  ["Substrate", "Hide Substrate", "⌘H"],
  ["Substrate", "Hide Others", "⌥⌘H"],
  ["Substrate", "Quit Substrate", "⌘Q"],
  ["Edit", "Cut", "⌘X"],
  ["Edit", "Copy", "⌘C"],
  ["Edit", "Paste", "⌘V"],
  ["Edit", "Paste and Match Style", "⌥⇧⌘V"],
  ["Edit", "Select All", "⌘A"],
  ["View", "Toggle Full Screen", "⌃⌘F"],
  ["View", "Actual Size", "⌘0"],
  ["View", "Zoom In", "⌘+"],
  ["View", "Zoom Out", "⌘-"],
  ["Help", "Reload", "⌘R"],
  ["Help", "Toggle Developer Tools", "⌥⌘I"],
];

const groups = shortcutGroups([...COMMANDS, ...ROLE_KEYS], BOX_KEYS);
const rows = groups.flatMap((group) => group.rows.map((row) => [group.title, row.title, row.keys]));
const count = (wanted: string[]) => rows.filter((row) => String(row) === String(wanted)).length;

void test("every command with a key has one row under its menu, its key as symbols", () => {
  for (const { menu, title, accelerator } of COMMANDS)
    if (accelerator !== null) {
      const wanted = [MENU_NAMES[menu], title, keySymbols(accelerator)];
      assert.strictEqual(count(wanted), 1, String(wanted));
    }
});

void test("no group holds two rows of one title and key", () => {
  const written = rows.map(String);
  assert.deepStrictEqual(
    written.filter((row, at) => written.indexOf(row) !== at),
    [],
  );
});

void test("Esc and ⇧Esc interrupt are listed once each, under Session", () => {
  const interrupts = rows.filter(([, title]) =>
    ["interrupt", "stop after this tool"].includes(title.toLowerCase()),
  );
  assert.deepStrictEqual(interrupts, [
    ["Session", "Interrupt", "esc"],
    ["Session", "Stop After This Tool", "⇧esc"],
  ]);
});

void test("the keys of Electron's role items are under their menus", () => {
  for (const wanted of ROLE_ROWS) assert.strictEqual(count(wanted), 1, String(wanted));
});

void test("every group of the boxes' keys appears, after the menus, with its rows", () => {
  assert.deepStrictEqual([...new Set(BOX_KEYS.map((key) => key.group))], BOX_GROUPS);
  const boxes = groups.slice(-BOX_GROUPS.length);
  assert.deepStrictEqual(
    boxes.map((group) => group.title),
    BOX_GROUPS,
  );
  assert.deepStrictEqual(
    boxes.flatMap((group) => group.rows.map((row) => [group.title, row.title, row.keys])),
    BOX_KEYS.map((key) => [key.group, key.title, key.keys]),
  );
});

void test("a box row has the app's words and its keys", () => {
  for (const wanted of [
    ["Quick Open", "choose / open", "↑↓ · ↵"],
    ["Quick Open", "open behind", "⌘↵"],
    ["the picker", "move / pick", "↑↓←→ · ↵"],
    ["the picker", "back", "esc"],
    ["find in file", "next / previous match", "↵ · ⇧↵"],
    ["find in file", "back to the code", "esc"],
    ["the top-bar rename", "save", "↵"],
    ["the top-bar rename", "cancel", "esc"],
    ["the bytes view", "move the caret", "↑↓←→"],
    ["the bytes view", "start and end of the row", "Home · End"],
    ["the bytes view", "type over a byte", "digits"],
    ["the input bar", "new line", "⇧↵ · ⌥↵"],
    ["the picker", "opens or folds", "⇧↵ · ⌥↵"],
    ["workspace search", "next match", "↵"],
    ["workspace search", "replace every match", "⇧⌘↵"],
    ["the records page", "move / pick", "↑↓ · ↵"],
    ["the records page", "opens or folds", "←→ · ⇧↵ · ⌥↵"],
    ["the records page", "close", "esc"],
    ["the language view", "turns", "↑↓"],
    ["the language view", "lanes", "←→"],
    ["the language view", "opens the turn in the stream", "↵"],
  ])
    assert.strictEqual(count(wanted), 1, String(wanted));
});
