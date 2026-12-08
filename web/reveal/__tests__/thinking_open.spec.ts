// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { test } from "node:test";
import assert from "node:assert";
import { liveOverride, rowOpen } from "../transcript/thinking_open";

void test("a row's override wins over the global flag; no override follows the flag", () => {
  for (const globalOpen of [false, true]) {
    assert.strictEqual(rowOpen(true, globalOpen), true);
    assert.strictEqual(rowOpen(false, globalOpen), false);
    assert.strictEqual(rowOpen(undefined, globalOpen), globalOpen);
  }
});

void test("an override from an earlier generation is dropped, so the row follows the flag", () => {
  assert.strictEqual(liveOverride({ gen: 3, open: true }, 3), true);
  assert.strictEqual(liveOverride({ gen: 3, open: false }, 3), false);
  assert.strictEqual(liveOverride({ gen: 3, open: true }, 4), undefined);
  assert.strictEqual(liveOverride(undefined, 4), undefined);
  assert.strictEqual(rowOpen(liveOverride({ gen: 3, open: false }, 4), true), true);
});
