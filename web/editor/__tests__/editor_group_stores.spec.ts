// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GROUP_FIELDS,
  closeEditorGroup,
  focusGroup,
  groupEditor,
  groupHolding,
  groupLayout,
  splitEditorGroup,
} from "../editor_groups";
import { editorFor } from "../editor_pane_state";

void test("a split opens an empty group that takes the focus; focusing back restores the first group's tabs", () => {
  editorFor(201).set({ tabs: ["first.ts"], active: "first.ts" });
  const out = splitEditorGroup(201, "right");
  assert.deepEqual(out, { group: 2, groups: 2 });
  assert.equal(groupLayout(201).getSnapshot().focused, 2);
  assert.deepEqual(editorFor(201).getSnapshot().tabs, []);
  assert.equal(groupHolding(201, "first.ts"), 1);
  focusGroup(201, 1);
  assert.deepEqual(editorFor(201).getSnapshot().tabs, ["first.ts"]);
  assert.equal(editorFor(201).getSnapshot().active, "first.ts");
});

void test("a fourth group across is refused", () => {
  assert.ok(splitEditorGroup(202, "right"));
  assert.ok(splitEditorGroup(202, "right"));
  assert.equal(splitEditorGroup(202, "right"), null);
});

void test("an unfocused group's facade writes its group fields to its own store and the rest to the pane", () => {
  splitEditorGroup(203, "right");
  focusGroup(203, 1);
  const second = groupEditor(203, 2);
  second.set({ tabs: ["second.ts"], dock: "right" });
  assert.deepEqual(second.getSnapshot().tabs, ["second.ts"]);
  assert.deepEqual(editorFor(203).getSnapshot().tabs, []);
  assert.equal(editorFor(203).getSnapshot().dock, "right");
  assert.equal(groupHolding(203, "second.ts"), 2);
  assert.equal(groupEditor(203, 2), second);
  let heard = 0;
  const stop = second.subscribe(() => heard++);
  second.set((state) => ({ tabs: [...state.tabs, "third.ts"] }));
  assert.equal(heard, 1);
  stop();
});

void test("the focused group's facade is the pane's own state", () => {
  splitEditorGroup(204, "down");
  const focused = groupEditor(204, 2);
  focused.set({ tabs: ["here.ts"] });
  assert.deepEqual(editorFor(204).getSnapshot().tabs, ["here.ts"]);
  assert.deepEqual(focused.getSnapshot(), editorFor(204).getSnapshot());
});

void test("closing the focused group hands its neighbour's fields to the pane; the last group stays", () => {
  editorFor(205).set({ tabs: ["left.ts"] });
  splitEditorGroup(205, "right");
  editorFor(205).set({ tabs: ["right.ts"] });
  assert.equal(closeEditorGroup(205, 2), true);
  assert.deepEqual(editorFor(205).getSnapshot().tabs, ["left.ts"]);
  assert.equal(groupLayout(205).getSnapshot().cells.length, 1);
  assert.equal(closeEditorGroup(205, 1), false);
});

void test("closing an unfocused group leaves the pane's fields alone", () => {
  editorFor(206).set({ tabs: ["one.ts"] });
  splitEditorGroup(206, "right");
  focusGroup(206, 1);
  assert.equal(closeEditorGroup(206, 2), true);
  assert.deepEqual(editorFor(206).getSnapshot().tabs, ["one.ts"]);
});

void test("focusing a group that does not exist changes nothing", () => {
  focusGroup(207, 9);
  assert.equal(groupLayout(207).getSnapshot().focused, 1);
});

void test("the group fields name tabs and active, and no pane-wide field", () => {
  assert.ok(GROUP_FIELDS.includes("tabs"));
  assert.ok(GROUP_FIELDS.includes("active"));
  assert.ok(!(GROUP_FIELDS as readonly string[]).includes("dock"));
});
