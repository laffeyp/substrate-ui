// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { test } from "node:test";
import assert from "node:assert";
import { advanceReveal } from "../transcript/reveal_text";

const TEXT = "alpha beta gamma delta";

void test("characters advance by rate times elapsed seconds", () => {
  assert.deepStrictEqual(advanceReveal(TEXT, 0, 500, 10, "char"), { cursor: 5, spentMs: 500 });
  assert.deepStrictEqual(advanceReveal(TEXT, 5, 1000, 4, "char"), { cursor: 9, spentMs: 1000 });
});

void test("words advance one whole word per step, leading space included", () => {
  assert.strictEqual(advanceReveal(TEXT, 0, 1000, 1, "word").cursor, 5);
  assert.strictEqual(advanceReveal(TEXT, 5, 2000, 1, "word").cursor, 16);
  assert.strictEqual(TEXT.slice(0, 16), "alpha beta gamma");
});

void test("a span shorter than one step leaves the cursor and spends nothing", () => {
  assert.deepStrictEqual(advanceReveal(TEXT, 3, 99, 10, "char"), { cursor: 3, spentMs: 0 });
  assert.deepStrictEqual(advanceReveal(TEXT, 5, 400, 2, "word"), { cursor: 5, spentMs: 0 });
});

void test("the cursor stops at the arrived length in both units", () => {
  assert.strictEqual(advanceReveal(TEXT, 20, 60_000, 50, "char").cursor, TEXT.length);
  assert.strictEqual(advanceReveal(TEXT, 17, 60_000, 50, "word").cursor, TEXT.length);
  assert.strictEqual(advanceReveal(TEXT, TEXT.length, 5000, 50, "char").cursor, TEXT.length);
});

void test("a cursor past a shortened text clamps to the new length", () => {
  assert.strictEqual(advanceReveal("abc", 40, 1000, 5, "word").cursor, 3);
});

void test("a zero, negative or infinite rate is the instant rate and jumps to the end", () => {
  for (const rate of [0, -3, Number.POSITIVE_INFINITY, Number.NaN]) {
    assert.deepStrictEqual(advanceReveal(TEXT, 0, 0, rate, "word"), {
      cursor: TEXT.length,
      spentMs: 0,
    });
  }
});

void test("spent time is the whole steps taken, so the remainder carries to the next frame", () => {
  const first = advanceReveal(TEXT, 0, 70, 40, "char");
  assert.deepStrictEqual(first, { cursor: 2, spentMs: 50 });
  const carried = advanceReveal(TEXT, first.cursor, 70 - first.spentMs + 30, 40, "char");
  assert.strictEqual(carried.cursor, 4);
});

void test("a step never lands between the halves of a surrogate pair", () => {
  const text = "a\u{1F600}b";
  assert.strictEqual(advanceReveal(text, 0, 200, 10, "char").cursor, 3);
});

void test("a cursor fed back over frames reaches the end and never passes it", () => {
  let cursor = 0;
  let pending = 0;
  const seen: number[] = [];
  for (let frame = 0; frame < 200; frame += 1) {
    pending += 16;
    const step = advanceReveal(TEXT, cursor, pending, 60, "char");
    pending -= step.spentMs;
    assert.ok(step.cursor >= cursor && step.cursor <= TEXT.length);
    cursor = step.cursor;
    seen.push(cursor);
  }
  assert.strictEqual(cursor, TEXT.length);
  assert.ok(
    seen.some((c) => c > 0 && c < TEXT.length),
    "the cursor was seen part way",
  );
});
