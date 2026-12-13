// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { test } from "node:test";
import assert from "node:assert";
import {
  displayedCursor,
  jumpToLive,
  paneFlow,
  pauseReveal,
  policyCursor,
} from "../transcript/reveal_text";
import type { RevealPolicy } from "../../surface/viewer_settings";

const POLICIES: RevealPolicy[] = ["strict", "offset", "realtime"];

void test("paused freezes the displayed cursor under every policy, real-time included", () => {
  for (const policy of POLICIES) {
    assert.strictEqual(displayedCursor(40, 100, true, policy, 20), 40);
  }
  assert.strictEqual(policyCursor(40, 100, "realtime", 20), 100);
  assert.notStrictEqual(displayedCursor(40, 100, true, "realtime", 20), 100);
});

void test("not paused, the displayed cursor is the policy's clamp; never above the total", () => {
  for (const policy of POLICIES) {
    assert.strictEqual(
      displayedCursor(40, 100, false, policy, 20),
      policyCursor(40, 100, policy, 20),
    );
    assert.ok(displayedCursor(250, 100, false, policy, 20) <= 100);
    assert.ok(displayedCursor(250, 100, true, policy, 20) <= 100);
  }
  assert.strictEqual(displayedCursor(-5, 100, true, "strict", 20), 0);
});

void test("pause toggles, resume keeps the frozen cursor, jump-to-live clears the pause", () => {
  const pane = "flow-a";
  assert.strictEqual(paneFlow(pane).paused, false);
  pauseReveal(pane);
  assert.strictEqual(paneFlow(pane).paused, true);
  assert.strictEqual(displayedCursor(40, 100, paneFlow(pane).paused, "strict", 20), 40);
  pauseReveal(pane);
  assert.strictEqual(paneFlow(pane).paused, false);
  assert.strictEqual(displayedCursor(40, 100, paneFlow(pane).paused, "strict", 20), 40);
  pauseReveal(pane);
  const before = paneFlow(pane).jumps;
  jumpToLive(pane);
  assert.strictEqual(paneFlow(pane).paused, false);
  assert.strictEqual(paneFlow(pane).jumps, before + 1);
});

void test("a second pane's flow is independent", () => {
  pauseReveal("flow-b");
  assert.strictEqual(paneFlow("flow-b").paused, true);
  assert.strictEqual(paneFlow("flow-c").paused, false);
  jumpToLive("flow-c");
  assert.strictEqual(paneFlow("flow-b").paused, true);
  assert.strictEqual(paneFlow("flow-b").jumps, 0);
  assert.strictEqual(paneFlow("flow-c").jumps, 1);
});
