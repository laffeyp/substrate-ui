// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// T4 invariant tests for draining transcript backlogs and delayed row draws.

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../../web/vocabulary/envelope_kinds.gen";
import { clocked, win, type Broken, type Rec } from "./invariants_support";

test("T4: a backlog that keeps draining breaks nothing, even when a row's own draw lags past the window", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  const step = (ms: number, r: Rec) => {
    at(ms);
    seen.push(...c.see(r));
  };
  step(0, win("STREAM_BATCH_FOLDED", { count: 20, first_seq: 0, last_seq: 19 }));
  for (let i = 0; i < 20; i += 1)
    step(
      800 + i * 700,
      win("TRANSCRIPT_ROW_DRAWN", {
        pane_id: 1,
        session_id: null,
        seq: i,
        kind: EnvelopeKind.ModelReply,
      }),
    );
  assert.ok(800 + 5 * 700 - 5 > 1_000, "row 5's draw does lag its append past the window");
  at(200_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
    JSON.stringify(seen.map((b) => b.rule)),
  );
});

test("T4: rows the window leaves undrawn break nothing while the latest row is drawn (sprint 529)", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  const step = (ms: number, r: Rec) => {
    at(ms);
    seen.push(...c.see(r));
  };
  step(0, win("STREAM_BATCH_FOLDED", { count: 30, first_seq: 0, last_seq: 29 }));
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]) {
    step(
      100 + i,
      win("TRANSCRIPT_ROW_DRAWN", {
        pane_id: 1,
        session_id: null,
        seq: i,
        kind: EnvelopeKind.ModelReply,
      }),
    );
  }
  at(1_000_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
    JSON.stringify(seen.map((b) => b.rule)),
  );
});

test("T4: a pane with a row appended that then draws or skips nothing for its window breaks T4 once", () => {
  const { c, at } = clocked();
  at(1_000);
  assert.deepStrictEqual(
    c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 1, last_seq: 1 })),
    [],
  );
  at(1_999);
  assert.deepStrictEqual(c.tick(), [], "inside the window");
  at(2_001);
  const got = c.tick();
  assert.deepStrictEqual(
    got.map((b) => b.rule),
    ["T4"],
  );
  const state = got[0].context.state as { from: Rec; waited_ms: number; within_ms: number };
  assert.strictEqual(state.from.name, "STREAM_BATCH_FOLDED");
  assert.ok(state.waited_ms > state.within_ms);
  assert.strictEqual(got[0].window_id, 1);
  at(4_000);
  assert.deepStrictEqual(
    c.tick().map((b) => b.rule),
    [],
    "a persistent stall does not re-break every tick",
  );
  at(4_100);
  c.see(
    win("TRANSCRIPT_ROW_DRAWN", {
      pane_id: 1,
      session_id: null,
      seq: 1,
      kind: EnvelopeKind.ModelReply,
    }),
  );
  at(6_000);
  assert.deepStrictEqual(
    c.tick().map((b) => b.rule),
    [],
    "answered: no backlog, no break",
  );
});
