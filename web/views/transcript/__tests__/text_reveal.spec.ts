// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { test } from "node:test";
import assert from "node:assert";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import {
  advanceReveal,
  advanceTail,
  displayedCursor,
  jumpToLive,
  liveTailOf,
  meteredRows,
  paneFlow,
  pauseReveal,
  policyCursor,
  revealRateFor,
  tailVisible,
  type TailRow,
} from "../text_reveal";
import { Row } from "../TranscriptRow";
import type { RevealPolicy } from "../../../surface/viewer_settings";
import type { TranscriptRow } from "../../../controller";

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

const REASONING = "weigh the two options";
const REPLY = "use the second option";

function tail(rate = 10): TailRow[] {
  return [
    { text: REASONING, rate },
    { text: REPLY, rate },
  ];
}

function row(seq: number, role: TranscriptRow["role"], text = ""): TranscriptRow {
  return { seq, kind: role, role, text };
}

void test("the reply shows nothing until the reasoning is full", () => {
  let cursor = 0;
  let pending = 0;
  const rows = tail();
  for (let frame = 0; frame < 400; frame += 1) {
    pending += 16;
    const step = advanceTail(rows, cursor, pending, "char");
    pending -= step.spentMs;
    cursor = step.cursor;
    const [reasoning, reply] = step.visible;
    if (reply > 0) assert.strictEqual(reasoning, REASONING.length);
    assert.ok(reasoning <= REASONING.length && reply <= REPLY.length);
  }
  assert.strictEqual(cursor, REASONING.length + REPLY.length);
});

void test("one step that crosses the boundary finishes the reasoning before it opens the reply", () => {
  const step = advanceTail(tail(), REASONING.length - 3, 800, "char");
  assert.deepStrictEqual(step.visible, [REASONING.length, 5]);
  assert.strictEqual(step.cursor, REASONING.length + 5);
});

void test("the cursor caps at the arrived total however long the elapsed time", () => {
  const step = advanceTail(tail(), 0, 3_600_000, "char");
  assert.strictEqual(step.cursor, REASONING.length + REPLY.length);
  assert.deepStrictEqual(step.visible, [REASONING.length, REPLY.length]);
});

void test("a cursor past a shortened tail clamps to the new total", () => {
  const step = advanceTail(tail(), 500, 0, "char");
  assert.strictEqual(step.cursor, REASONING.length + REPLY.length);
});

void test("text that arrives later is held behind the cursor", () => {
  const first = advanceTail([{ text: "abc", rate: 10 }], 0, 60_000, "char");
  assert.strictEqual(first.cursor, 3);
  const grown = advanceTail(
    [
      { text: "abcdef", rate: 10 },
      { text: "xyz", rate: 10 },
    ],
    first.cursor,
    100,
    "char",
  );
  assert.deepStrictEqual(grown.visible, [4, 0]);
});

void test("each row pays at its own rate on the one cursor", () => {
  const rows: TailRow[] = [
    { text: "aaaa", rate: 4 },
    { text: "bbbb", rate: 8 },
  ];
  const step = advanceTail(rows, 0, 1500, "char");
  assert.deepStrictEqual(step.visible, [4, 4]);
  assert.strictEqual(step.spentMs, 1500);
});

void test("words advance across a row boundary without gluing the last word to the next row", () => {
  const rows: TailRow[] = [
    { text: "one two", rate: 1 },
    { text: "three four", rate: 1 },
  ];
  assert.deepStrictEqual(advanceTail(rows, 0, 2000, "word").visible, [7, 0]);
  assert.deepStrictEqual(advanceTail(rows, 0, 3000, "word").visible, [7, 5]);
});

void test("an instant rate shows the whole tail at once", () => {
  const step = advanceTail(tail(Number.POSITIVE_INFINITY), 0, 0, "word");
  assert.deepStrictEqual(step.visible, [REASONING.length, REPLY.length]);
});

void test("visible lengths follow the cursor row by row", () => {
  assert.deepStrictEqual(tailVisible(tail(), 0), [0, 0]);
  assert.deepStrictEqual(tailVisible(tail(), 7), [7, 0]);
  assert.deepStrictEqual(tailVisible(tail(), REASONING.length + 4), [REASONING.length, 4]);
});

void test("an empty tail advances to zero", () => {
  assert.deepStrictEqual(advanceTail([], 5, 1000, "word"), { cursor: 0, spentMs: 0, visible: [] });
});

void test("the live tail is the current turn's thinking and reply rows, in order", () => {
  const rows = [
    row(1, "user", "first"),
    row(2, "thinking", "old"),
    row(3, "model", "old reply"),
    row(4, "park"),
    row(5, "user", "second"),
    row(6, "thinking", "t"),
    row(7, "tool", "call bash"),
    row(8, "thinking", "u"),
    row(9, "model", "r"),
  ];
  const live = liveTailOf(rows);
  assert.strictEqual(live.boundary, 5);
  assert.deepStrictEqual(
    live.rows.map((r) => r.seq),
    [6, 8, 9],
  );
});

void test("a returned turn stays the tail so its reveal can finish", () => {
  const live = liveTailOf([
    row(1, "user"),
    row(2, "thinking", "t"),
    row(3, "model", "r"),
    row(4, "park"),
  ]);
  assert.strictEqual(live.boundary, 1);
  assert.deepStrictEqual(
    live.rows.map((r) => r.seq),
    [2, 3],
  );
});

void test("a new message leaves the tail empty, and an earlier turn is not in it", () => {
  const live = liveTailOf([row(1, "user"), row(2, "model", "r"), row(3, "park"), row(-9, "user")]);
  assert.deepStrictEqual(live.rows, []);
  assert.strictEqual(live.boundary, -9);
});

void test("a park ahead of the turn's text bounds it", () => {
  const live = liveTailOf([row(1, "model", "a"), row(2, "park"), row(3, "model", "b")]);
  assert.strictEqual(live.boundary, 2);
  assert.deepStrictEqual(
    live.rows.map((r) => r.seq),
    [3],
  );
});

void test("a tail with no boundary is not live and meters nothing", () => {
  const live = liveTailOf([row(1, "thinking", "t"), row(2, "model", "r")]);
  assert.strictEqual(live.boundary, Number.NEGATIVE_INFINITY);
  assert.strictEqual(live.rows.length, 2);
  assert.deepStrictEqual(meteredRows(live), []);
});

void test("a tail after a user row, an ended row or a park is metered", () => {
  for (const role of ["user", "ended", "park"] as const) {
    const rows =
      role === "park"
        ? [row(1, "model", "x"), row(2, role), row(3, "model", "r")]
        : [row(1, role), row(2, "model", "r")];
    assert.strictEqual(meteredRows(liveTailOf(rows)).length, 1);
  }
});

void test("a row handed no shown length is drawn, and only a shown of zero hides it", () => {
  const draw = (shown?: number): string =>
    renderToString(
      createElement(Row, {
        row: row(1, "model", "hello"),
        progressText: "",
        progressEof: false,
        droppedLines: 0,
        shown,
      }),
    );
  assert.ok(!draw().includes("display:none"));
  assert.ok(draw().includes("hello"));
  assert.ok(!draw(5).includes("display:none"));
  assert.ok(draw(0).includes("display:none"));
  assert.ok(!draw(0).includes("hello"));
});

void test("real-time returns the arrived total for a partially metered tail", () => {
  assert.strictEqual(policyCursor(0, 120, "realtime", 80), 120);
  assert.strictEqual(policyCursor(37, 120, "realtime", 80), 120);
  assert.strictEqual(policyCursor(120, 120, "realtime", 80), 120);
});

void test("strict returns the metered cursor unchanged", () => {
  assert.strictEqual(policyCursor(0, 500, "strict", 80), 0);
  assert.strictEqual(policyCursor(37, 500, "strict", 80), 37);
  assert.strictEqual(policyCursor(500, 500, "strict", 80), 500);
});

void test("offset leaves a cursor within the cap alone and snaps one beyond it to head minus cap", () => {
  assert.strictEqual(policyCursor(60, 100, "offset", 80), 60);
  assert.strictEqual(policyCursor(20, 100, "offset", 80), 20);
  assert.strictEqual(policyCursor(10, 100, "offset", 80), 20);
  assert.strictEqual(policyCursor(0, 500, "offset", 80), 420);
});

void test("offset never returns above the total or below the metered cursor", () => {
  for (const total of [0, 1, 79, 80, 81, 500]) {
    for (const cap of [1, 80, 1000]) {
      for (const metered of [0, 1, total >> 1, total]) {
        const shown = policyCursor(metered, total, "offset", cap);
        assert.ok(shown <= total, `above total: ${metered} ${total} ${cap}`);
        assert.ok(shown >= Math.min(metered, total), `below metered: ${metered} ${total} ${cap}`);
        assert.ok(
          total - shown <= Math.max(cap, total - metered),
          `lag past cap: ${metered} ${total} ${cap}`,
        );
      }
    }
  }
});

void test("a metered cursor already at the total stays there under every policy", () => {
  for (const policy of ["realtime", "offset", "strict"] as const) {
    assert.strictEqual(policyCursor(42, 42, policy, 10), 42);
  }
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
