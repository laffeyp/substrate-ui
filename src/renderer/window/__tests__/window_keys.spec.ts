// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's keys (src/renderer/window/window_keys.ts, sprint 326).
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { windowKey, type KeyContext, type KeyLike } from "../window_keys";
import { TurnInterruptedTier } from "../../vocabulary/signals.gen";

const CTX: KeyContext = {
  typing: false,
  targetTyping: false,
  caretOnly: false,
  surface: null,
  revealed: false,
  editor: false,
  pickerFocused: false,
  languageTurns: false,
  findOpen: false,
  dialogOpen: false,
  cardOpen: false,
  running: false,
};
const key = (k: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

test("⌘C is the page's copy; Ctrl+C with a caret in a text box interrupts (F336)", () => {
  const box = { ...CTX, typing: true, caretOnly: true };
  assert.strictEqual(windowKey(key("c", { metaKey: true }), box), null);
  assert.strictEqual(windowKey(key("C", { metaKey: true }), box), null);
  assert.deepStrictEqual(windowKey(key("c", { ctrlKey: true }), box), {
    kind: "interrupt",
    tier: "hard",
  });
  assert.strictEqual(windowKey(key("c", { ctrlKey: true }), { ...box, caretOnly: false }), null);
  assert.strictEqual(windowKey(key("c", { ctrlKey: true }), CTX), null);
});

test("Escape closes the innermost open thing, else interrupts a running turn, ⇧ softly", () => {
  const all = {
    ...CTX,
    findOpen: true,
    dialogOpen: true,
    cardOpen: true,
    surface: "records" as const,
    running: true,
  };
  assert.deepStrictEqual(windowKey(key("Escape"), all), { kind: "close-find" });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...all, findOpen: false }), {
    kind: "close-dialog",
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...all, findOpen: false, dialogOpen: false }), {
    kind: "close-cards",
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...CTX, surface: "assay" }), {
    kind: "close-surface",
  });
  assert.deepStrictEqual(windowKey(key("Escape", { shiftKey: true }), { ...CTX, running: true }), {
    kind: "interrupt",
    tier: "soft",
  });
  assert.strictEqual(windowKey(key("Escape"), CTX), null);
});

test("the ⌘ keys", () => {
  assert.deepStrictEqual(windowKey(key("m", { metaKey: true }), CTX), { kind: "toggle-meta" });
  assert.strictEqual(windowKey(key("m", { metaKey: true, shiftKey: true }), CTX), null);
  assert.deepStrictEqual(windowKey(key("E", { metaKey: true }), CTX), { kind: "toggle-tools" });
  assert.deepStrictEqual(windowKey(key("t", { metaKey: true }), CTX), { kind: "toggle-thinking" });
  assert.deepStrictEqual(windowKey(key("T", { metaKey: true }), CTX), { kind: "toggle-thinking" });
  assert.strictEqual(windowKey(key("T", { metaKey: true, shiftKey: true }), CTX), null);
  assert.strictEqual(
    windowKey({ ...key("†", { metaKey: true, altKey: true }), code: "KeyT" }, CTX),
    null,
  );
  assert.strictEqual(windowKey(key("t"), CTX), null);
  assert.deepStrictEqual(windowKey(key("d", { metaKey: true }), CTX), {
    kind: "split",
    dir: "right",
  });
  assert.deepStrictEqual(windowKey(key("D", { metaKey: true, shiftKey: true }), CTX), {
    kind: "split",
    dir: "down",
  });
  assert.deepStrictEqual(windowKey(key("f", { metaKey: true }), CTX), { kind: "toggle-find" });
  assert.deepStrictEqual(windowKey(key(",", { metaKey: true }), CTX), { kind: "settings" });
  const bracket = (code: string, mods: Partial<KeyLike> = {}): KeyLike => ({
    ...key(code === "BracketRight" ? "]" : "[", { metaKey: true, ...mods }),
    code,
  });
  assert.deepStrictEqual(windowKey(bracket("BracketRight"), CTX), {
    kind: "reveal-rate",
    dir: "up",
    channel: "reply",
  });
  assert.deepStrictEqual(windowKey(bracket("BracketLeft"), CTX), {
    kind: "reveal-rate",
    dir: "down",
    channel: "reply",
  });
  assert.deepStrictEqual(
    windowKey({ ...bracket("BracketRight", { shiftKey: true }), key: "}" }, CTX),
    { kind: "reveal-rate", dir: "up", channel: "thinking" },
  );
  assert.deepStrictEqual(
    windowKey({ ...bracket("BracketLeft", { shiftKey: true }), key: "{" }, CTX),
    { kind: "reveal-rate", dir: "down", channel: "thinking" },
  );
  for (const shiftKey of [false, true]) {
    assert.strictEqual(
      windowKey(bracket("BracketRight", { shiftKey }), { ...CTX, editor: true }),
      null,
    );
    assert.strictEqual(
      windowKey(bracket("BracketLeft", { shiftKey }), { ...CTX, editor: true }),
      null,
    );
  }
  assert.strictEqual(windowKey({ ...key("]"), code: "BracketRight" }, CTX), null);
  assert.strictEqual(windowKey(bracket("BracketRight", { ctrlKey: true }), CTX), null);
  const period = (mods: Partial<KeyLike> = {}): KeyLike => ({
    ...key(".", { metaKey: true, ...mods }),
    code: "Period",
  });
  assert.deepStrictEqual(windowKey(period(), CTX), { kind: "reveal-flow", op: "hold" });
  assert.deepStrictEqual(windowKey({ ...period({ shiftKey: true }), key: ">" }, CTX), {
    kind: "reveal-flow",
    op: "head",
  });
  assert.strictEqual(windowKey(period(), { ...CTX, editor: true }), null);
  assert.strictEqual(windowKey(period({ shiftKey: true }), { ...CTX, editor: true }), null);
  assert.strictEqual(windowKey(period({ ctrlKey: true }), CTX), null);
  assert.strictEqual(windowKey({ ...key("."), code: "Period" }, CTX), null);
});

void test("⌘1 … ⌘8 focus the panes and ⇧⌘A opens Assays, in the editor too", () => {
  const digit = (pane: number, mods: Partial<KeyLike> = {}): KeyLike => ({
    ...key(String(pane), { metaKey: true, ...mods }),
    code: `Digit${pane}`,
  });
  const assays: KeyLike = { ...key("a", { metaKey: true, shiftKey: true }), code: "KeyA" };
  for (const context of [CTX, { ...CTX, editor: true, typing: true, editorCode: true }]) {
    for (const pane of [1, 2, 3, 4, 5, 6, 7, 8])
      assert.deepStrictEqual(windowKey(digit(pane), context), { kind: "focus-pane", pane });
    assert.strictEqual(windowKey(digit(9), context), null);
    for (const held of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }])
      assert.strictEqual(windowKey(digit(3, held), context), null);
    assert.deepStrictEqual(windowKey(assays, context), { kind: "toggle-assays" });
    assert.strictEqual(windowKey({ ...assays, altKey: true }, context), null);
    assert.strictEqual(windowKey({ ...assays, ctrlKey: true }, context), null);
  }
});

test("the arrows go to the records list, the picker, or the language lens, by what has them", () => {
  assert.deepStrictEqual(windowKey(key("ArrowDown"), { ...CTX, surface: "records" }), {
    kind: "records",
  });
  assert.strictEqual(
    windowKey(key("ArrowDown"), { ...CTX, surface: "records", typing: true }),
    null,
  );
  assert.strictEqual(
    windowKey(key("ArrowDown"), { ...CTX, surface: "records", dialogOpen: true }),
    null,
  );
  assert.deepStrictEqual(windowKey(key("Escape"), { ...CTX, pickerFocused: true }), {
    kind: "picker",
  });
  assert.strictEqual(
    windowKey(key("ArrowUp"), { ...CTX, pickerFocused: true, revealed: true }),
    null,
  );
  assert.deepStrictEqual(windowKey(key("Enter"), { ...CTX, revealed: true, languageTurns: true }), {
    kind: "language",
  });
  assert.strictEqual(
    windowKey(key("Enter"), { ...CTX, revealed: true, languageTurns: true, targetTyping: true }),
    null,
  );
  assert.strictEqual(
    windowKey(key("Escape"), { ...CTX, revealed: true, languageTurns: true }),
    null,
  );
});

test("⌘⇧E toggles the editor; Escape in the editor is the pane's: the cascade, then the interrupt (sprint 447)", () => {
  assert.deepStrictEqual(windowKey(key("E", { metaKey: true, shiftKey: true }), CTX), {
    kind: "toggle-editor",
  });
  assert.deepStrictEqual(
    windowKey(key("e", { metaKey: true, shiftKey: true }), { ...CTX, editor: true, typing: true }),
    { kind: "toggle-editor" },
  );
  assert.strictEqual(
    windowKey(key("E", { metaKey: true, shiftKey: true, altKey: true }), CTX),
    null,
  );
  assert.strictEqual(
    windowKey(key("E", { metaKey: true, shiftKey: true, ctrlKey: true }), CTX),
    null,
  );
  assert.deepStrictEqual(windowKey(key("e", { metaKey: true }), { ...CTX, editor: true }), {
    kind: "toggle-tools",
  });
  const ed = { ...CTX, editor: true, running: true };
  assert.deepStrictEqual(windowKey(key("Escape"), ed), {
    kind: "interrupt",
    tier: TurnInterruptedTier.HARD,
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...ed, typing: true }), {
    kind: "interrupt",
    tier: TurnInterruptedTier.HARD,
  });
  assert.deepStrictEqual(windowKey(key("Escape", { shiftKey: true }), ed), {
    kind: "interrupt",
    tier: TurnInterruptedTier.SOFT,
  });
  assert.strictEqual(windowKey(key("Escape"), { ...ed, running: false }), null);
  assert.deepStrictEqual(windowKey(key("Escape"), { ...ed, findOpen: true }), {
    kind: "close-find",
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...ed, dialogOpen: true }), {
    kind: "close-dialog",
  });
  assert.strictEqual(windowKey(key("Escape"), { ...ed, vimCode: true }), null);
  assert.deepStrictEqual(
    windowKey(
      { key: "m", code: "KeyM", metaKey: true, ctrlKey: false, shiftKey: false, altKey: false },
      ed,
    ),
    { kind: "toggle-meta" },
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "f", code: "KeyF", metaKey: true, ctrlKey: false, shiftKey: false, altKey: false },
      ed,
    ),
    { kind: "editor-find", field: "query" },
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "ƒ", code: "KeyF", metaKey: true, ctrlKey: false, shiftKey: false, altKey: true },
      ed,
    ),
    { kind: "editor-find", field: "replace" },
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "f", code: "KeyF", metaKey: true, ctrlKey: false, shiftKey: false, altKey: false },
      { ...ed, editorTerminal: true },
    ),
    { kind: "toggle-find" },
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "F", code: "KeyF", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false },
      ed,
    ),
    { kind: "editor-search" },
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "F", code: "KeyF", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false },
      { ...ed, editorTerminal: true },
    ),
    { kind: "editor-search" },
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "F", code: "KeyF", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false },
      CTX,
    ),
    { kind: "toggle-find" },
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "å", code: "KeyA", metaKey: false, ctrlKey: false, shiftKey: false, altKey: true },
      { ...ed, editorCode: true },
    ),
    { kind: "add-selection" },
  );
  assert.strictEqual(
    windowKey(
      { key: "å", code: "KeyA", metaKey: false, ctrlKey: false, shiftKey: false, altKey: true },
      ed,
    ),
    null,
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "A", code: "KeyA", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false },
      { ...ed, editorCode: true },
    ),
    { kind: "toggle-assays" },
  );
  assert.strictEqual(
    windowKey(
      { key: "Å", code: "KeyA", metaKey: false, ctrlKey: false, shiftKey: true, altKey: true },
      { ...ed, editorCode: true },
    ),
    null,
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "p", code: "KeyP", metaKey: true, ctrlKey: false, shiftKey: false, altKey: false },
      ed,
    ),
    { kind: "quick-open" },
  );
  assert.strictEqual(
    windowKey(
      { key: "p", code: "KeyP", metaKey: true, ctrlKey: false, shiftKey: false, altKey: false },
      CTX,
    ),
    null,
  );
  assert.deepStrictEqual(
    windowKey(
      { key: "ƒ", code: "KeyF", metaKey: true, ctrlKey: false, shiftKey: false, altKey: true },
      { ...ed, editorTree: true },
    ),
    { kind: "tree-find" },
  );
  assert.strictEqual(windowKey(key("Escape"), { ...ed, vimCode: true }), null);
  assert.deepStrictEqual(windowKey(key("Escape"), { ...ed, vimCode: true, findOpen: true }), {
    kind: "close-find",
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...ed, findOpen: true }), {
    kind: "close-find",
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...ed, dialogOpen: true }), {
    kind: "close-dialog",
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...ed, cardOpen: true }), {
    kind: "close-cards",
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...CTX, surface: "assay", running: true }), {
    kind: "close-surface",
  });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...CTX, running: true }), {
    kind: "interrupt",
    tier: "hard",
  });
});

test("⌥⌘L, ⌥⌘R and ⌘J fold the editor's columns, and do nothing outside it", () => {
  const ed = { ...CTX, editor: true };
  assert.deepStrictEqual(
    windowKey({ ...key("¬", { metaKey: true, altKey: true }), code: "KeyL" }, ed),
    { kind: "fold-editor", column: "left" },
  );
  assert.deepStrictEqual(
    windowKey({ ...key("®", { metaKey: true, altKey: true }), code: "KeyR" }, ed),
    { kind: "fold-editor", column: "right" },
  );
  assert.deepStrictEqual(windowKey(key("j", { metaKey: true }), ed), {
    kind: "fold-editor",
    column: "bottom",
  });
  assert.deepStrictEqual(windowKey(key("j", { metaKey: true }), { ...ed, typing: true }), {
    kind: "fold-editor",
    column: "bottom",
  });
  assert.strictEqual(
    windowKey({ ...key("¬", { metaKey: true, altKey: true }), code: "KeyL" }, CTX),
    null,
  );
  assert.strictEqual(windowKey(key("j", { metaKey: true }), CTX), null);
});

test("⌘D and ⌘⇧D split the editor in the editor and the pane outside it", () => {
  const ed = { ...CTX, editor: true };
  assert.deepStrictEqual(windowKey(key("d", { metaKey: true }), ed), {
    kind: "editor-split",
    dir: "right",
  });
  assert.deepStrictEqual(windowKey(key("D", { metaKey: true, shiftKey: true }), ed), {
    kind: "editor-split",
    dir: "down",
  });
  assert.deepStrictEqual(windowKey(key("d", { metaKey: true }), CTX), {
    kind: "split",
    dir: "right",
  });
});

test("sprint 457: with the right-click menu open, Escape closes it before anything else, and ↑ ↓ ↵ are the menu's", () => {
  const open = {
    ...CTX,
    menuOpen: true,
    editor: true,
    running: true,
    findOpen: true,
    dialogOpen: true,
    editorCode: true,
    typing: true,
  };
  assert.deepStrictEqual(windowKey(key("Escape"), open), { kind: "close-menu" });
  assert.deepStrictEqual(windowKey(key("Escape", { shiftKey: true }), open), {
    kind: "close-menu",
  });
  for (const k of ["ArrowUp", "ArrowDown", "Enter"])
    assert.deepStrictEqual(windowKey(key(k), open), { kind: "menu" });
  assert.deepStrictEqual(windowKey(key("p", { metaKey: true }), open), { kind: "quick-open" });
  assert.deepStrictEqual(windowKey(key("Escape"), { ...CTX, editor: true, running: true }), {
    kind: "interrupt",
    tier: "hard",
  });
});

void test("⇧⌘P opens the command palette everywhere, the editor included", () => {
  const press = key("P", { code: "KeyP", metaKey: true, shiftKey: true });
  for (const context of [
    CTX,
    { ...CTX, typing: true, targetTyping: true },
    { ...CTX, editor: true, editorCode: true },
    { ...CTX, surface: "records" as const },
  ])
    assert.deepStrictEqual(windowKey(press, context), { kind: "command-palette" });
  assert.strictEqual(windowKey({ ...press, altKey: true }, CTX), null);
});
