// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Each pane holds its own draft: text and chips put in one pane appear in no other. A command's
// menu opens with the current choice highlighted, and ↵ then runs the command bare.

import { test } from "node:test";
import assert from "node:assert";
import type { SlashCatalogEntry } from "../../../controller";
import { addChip, barKey, litChoice, paneInput, pickRow, rowsFor, setText } from "../input_draft";

const CATALOG: SlashCatalogEntry[] = [
  {
    name: "length",
    aliases: [],
    usage: "/length <terse|normal|full>",
    about: "set the reply length",
    choices: ["terse", "normal", "full"],
    current: "normal",
  },
];

const key = (name: string) => ({
  key: name,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ctrlKey: false,
  preventDefault: () => undefined,
  target: null,
});

void test("text typed in one pane stays out of the other", () => {
  setText(1, "for the first pane");
  assert.strictEqual(paneInput(1).text, "for the first pane");
  assert.strictEqual(paneInput(2).text, "");
  setText(2, "for the second");
  assert.strictEqual(paneInput(1).text, "for the first pane");
});

void test("a chip added in one pane stays out of the other", () => {
  addChip(3, { kind: "file", label: "a.ts", ref: "a.ts" });
  assert.strictEqual(paneInput(3).chips.length, 1);
  assert.strictEqual(paneInput(4).chips.length, 0);
});

void test("a menu with a current choice opens with it highlighted, and typing on lights nothing", () => {
  const commands = { slashCatalog: () => CATALOG };
  (globalThis as unknown as { window: unknown }).window = { __vm: { get: () => ({ commands }) } };
  setText(5, "/length ");
  assert.strictEqual(litChoice(5), 1);
  assert.strictEqual(paneInput(5).slashSel, null);
  setText(5, "/length n");
  assert.strictEqual(litChoice(5), null);
  setText(5, "/");
  pickRow(5, rowsFor(5)[0]);
  assert.strictEqual(litChoice(5), 1);
  setText(5, "/len");
  barKey(5, key("Tab"));
  assert.strictEqual(paneInput(5).text, "/length ");
  assert.strictEqual(litChoice(5), 1);
  barKey(5, key("ArrowDown"));
  assert.strictEqual(litChoice(5), 2);
  barKey(5, key("ArrowDown"));
  assert.strictEqual(litChoice(5), null);
  barKey(5, key("ArrowUp"));
  assert.strictEqual(litChoice(5), 2);
  setText(5, "/length ");
  barKey(5, key("ArrowUp"));
  assert.strictEqual(litChoice(5), 0);
});

void test("Enter on a freshly opened menu runs the command bare", () => {
  const sent: string[] = [];
  const language = {
    name: "language",
    aliases: [],
    usage: "/language [open|clear|off|on]",
    about: "open the language lens",
    choices: ["open", "clear", "off", "on"],
    current: "on",
  };
  const commands = {
    slashCatalog: () => [language],
    submitLine: (line: string) => sent.push(line),
  };
  (globalThis as unknown as { window: unknown }).window = { __vm: { get: () => ({ commands }) } };
  setText(6, "/language ");
  barKey(6, key("Enter"));
  assert.deepStrictEqual(sent, ["/language"]);
});
