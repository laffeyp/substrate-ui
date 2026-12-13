// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dropEditor,
  editor,
  editorFor,
  initialEditorState,
  notifyShownEditor,
  showEditorFor,
} from "../editor_pane_state";
import { groupLayout, splitEditorGroup } from "../editor_groups";

void test("a pane's editor starts from the initial fields, including the drawn ones", () => {
  const fresh = editorFor(101).getSnapshot();
  assert.deepEqual(fresh, initialEditorState());
  assert.equal(fresh.treeRows, 0);
  assert.equal(fresh.anchor, null);
  assert.equal(fresh.dock, "bottom");
  assert.deepEqual(fresh.inspector, { outlineRows: 0, hunks: 0, activityRows: 0, historyRows: 0 });
});

void test("each pane has its own store, made once", () => {
  assert.equal(editorFor(102), editorFor(102));
  editorFor(102).set({ tabs: ["a.txt"] });
  assert.deepEqual(editorFor(103).getSnapshot().tabs, []);
});

void test("`editor` and the gate global read the shown pane's store", () => {
  showEditorFor(104, "session-104");
  editorFor(104).set({ active: "x.ts" });
  assert.equal(editor.getSnapshot().active, "x.ts");
  showEditorFor(105, "session-105");
  assert.equal(editor.getSnapshot().active, null);
  editor.set({ active: "y.ts" });
  assert.equal(editorFor(105).getSnapshot().active, "y.ts");
  const gate = (globalThis as unknown as Record<string, unknown>).__substrateEditor;
  assert.equal(gate, editor);
});

void test("a listener of `editor` hears the shown pane and not another", () => {
  showEditorFor(106, "session-106");
  editorFor(107);
  let heard = 0;
  const stop = editor.subscribe(() => heard++);
  editorFor(107).set({ dock: "right" });
  assert.equal(heard, 0);
  editorFor(106).set({ dock: "right" });
  assert.equal(heard, 1);
  notifyShownEditor(107);
  assert.equal(heard, 1);
  notifyShownEditor(106);
  assert.equal(heard, 2);
  stop();
  editorFor(106).set({ swapped: true });
  assert.equal(heard, 2);
});

void test("a pane bound to another session gets a fresh editor and a single group", () => {
  showEditorFor(108, "session-a");
  editorFor(108).set({ tabs: ["kept.ts"] });
  splitEditorGroup(108, "right");
  assert.equal(groupLayout(108).getSnapshot().cells.length, 2);
  showEditorFor(108, "session-a");
  assert.equal(groupLayout(108).getSnapshot().cells.length, 2);
  showEditorFor(108, "session-b");
  assert.deepEqual(editorFor(108).getSnapshot().tabs, []);
  assert.equal(groupLayout(108).getSnapshot().cells.length, 1);
});

void test("a dropped pane's editor and groups go", () => {
  editorFor(109).set({ tabs: ["gone.ts"] });
  splitEditorGroup(109, "down");
  dropEditor(109);
  assert.deepEqual(editorFor(109).getSnapshot().tabs, []);
  assert.equal(groupLayout(109).getSnapshot().cells.length, 1);
});
