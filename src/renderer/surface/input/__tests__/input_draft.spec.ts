// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Each pane holds its own draft: text and chips put in one pane appear in no other.

import { test } from "node:test";
import assert from "node:assert";
import { addChip, paneInput, setText } from "../input_draft";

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
