// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { test } from "node:test";
import assert from "node:assert";
import {
  pickRevealUnit,
  readSaved,
  REVEAL_RATE_MAX,
  setRevealRate,
  setRevealRateThinking,
  settings,
} from "../../surface/viewer_settings";
import { revealRateFor } from "../../reveal/transcript/reveal_text";

const stored = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  },
};

const SAVED_KEY = "substrate-ui.settings";

void test("the reasoning rate, the reply rate and the unit survive a save and a read", () => {
  setRevealRate(7);
  setRevealRateThinking(2);
  pickRevealUnit("char");
  const patch = readSaved(stored.get(SAVED_KEY) ?? null);
  assert.strictEqual(patch.revealRate, 7);
  assert.strictEqual(patch.revealRateThinking, 2);
  assert.strictEqual(patch.revealUnit, "char");
  assert.strictEqual(settings.getSnapshot().revealRateThinking, 2);
});

void test("a saved reasoning rate that is negative or not a number is left at its default", () => {
  assert.strictEqual(
    readSaved(JSON.stringify({ revealRateThinking: -1 })).revealRateThinking,
    undefined,
  );
  assert.strictEqual(
    readSaved(JSON.stringify({ revealRateThinking: "fast" })).revealRateThinking,
    undefined,
  );
  assert.strictEqual(readSaved(JSON.stringify({ revealRateThinking: 0 })).revealRateThinking, 0);
});

void test("a rate set past the control's range is held at the range's ends", () => {
  setRevealRate(REVEAL_RATE_MAX * 10);
  assert.strictEqual(settings.getSnapshot().revealRate, REVEAL_RATE_MAX);
  setRevealRateThinking(-5);
  assert.strictEqual(settings.getSnapshot().revealRateThinking, 0);
});

void test("a thinking-role key takes the reasoning rate and a model-role key takes the reply rate", () => {
  const state = { revealRate: 30, revealRateThinking: 3 };
  assert.strictEqual(revealRateFor("thinking:s_1:12", state), 3);
  assert.strictEqual(revealRateFor("model:s_1:13", state), 30);
  assert.strictEqual(revealRateFor("model:-:4", state), 30);
});

void test("a session id that begins with thinking does not change the role read from the key", () => {
  const state = { revealRate: 30, revealRateThinking: 3 };
  assert.strictEqual(revealRateFor("model:thinking-session:1", state), 30);
});
