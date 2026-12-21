// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Timing invariant tests for responses that arrive inside their allowed windows.

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../renderer/vocabulary/envelope_kinds.gen";
import { clocked, main, srv, win, type Broken, type Rec } from "./invariants_support";

test("answers inside their windows break no timing rule", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  const step = (ms: number, r: Rec) => {
    at(ms);
    seen.push(...c.see(r));
  };
  step(0, main("SERVER_SPAWNED", { pid: 1, packaged: false }));
  step(4_900, main("SERVER_BOUND", { port: 1, ms: 4_900 }));
  step(
    5_000,
    win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }),
  );
  step(
    14_800,
    srv("SESSION_CREATED", {
      session_id: "s1",
      driver: "deterministic",
      workspace_shape: "sandbox",
    }),
  );
  step(
    14_900,
    win("SESSION_OPEN_ACKED", { session_id: "s1", name: null, driver: "deterministic" }),
  );
  step(15_000, win("STREAM_BATCH_FOLDED", { count: 2, first_seq: 7, last_seq: 8 }));
  step(
    15_900,
    win("TRANSCRIPT_ROW_DRAWN", {
      pane_id: 1,
      session_id: "s1",
      seq: 7,
      kind: EnvelopeKind.ModelReply,
    }),
  );
  step(
    16_000,
    win("TRANSCRIPT_ROWS_SKIPPED", { count: 1, reasons: { hidden_kind: 1 }, last_seq: 8 }),
  );
  step(16_000, win("TURN_SUBMITTED", { session_id: "s1", turn_index: 0, text_length: 5 }));
  step(24_900, srv("TURN_ACCEPTED", { session_id: "s1", turn_index: 0, attachments: 0 }));
  step(25_000, win("TURN_ACK", { session_id: "s1" }));
  step(30_000, main("APP_QUIT_REQUESTED", { cause: "menu" }));
  at(74_000);
  seen.push(...c.tick());
  step(
    74_900,
    main("APP_QUIT_COMPLETED", {
      server_exit_code: 0,
      windows_opened: 1,
      signals_written: 20,
      signals_lost: 0,
    }),
  );
  at(200_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
  );
});

test("a wait whose pane or window is gone breaks nothing", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  seen.push(...c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 1, last_seq: 1 }, 2)));
  seen.push(...c.see(win("PANE_CLOSED", { pane_id: 2, had_session: true }, 2)));
  seen.push(...c.see(win("SESSION_ATTACH_STARTED", { session_id: "s" }, 1)));
  seen.push(...c.see(win("TURN_SUBMITTED", { session_id: "s", turn_index: 0, text_length: 1 }, 1)));
  seen.push(...c.see(win("WINDOW_BOOTED", { vocab_version: "0.21" }, null)));
  seen.push(
    ...c.see(
      win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }, 1),
    ),
  );
  seen.push(...c.see({ process: "main", window_id: 1, name: "WINDOW_CLOSED", payload: {} }));
  at(100_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
  );
});

test("each timing rule breaks once its window passes, found by tick or by the next record", () => {
  const cases: [string, Rec, number][] = [
    ["T1", main("SERVER_SPAWNED", { pid: 1, packaged: false }), 5_001],
    ["T3", main("APP_QUIT_REQUESTED", { cause: "menu" }), 45_001],
    ["T4", win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 9, last_seq: 9 }), 1_001],
    [
      "T5",
      win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }),
      10_001,
    ],
    ["T6", win("TURN_SUBMITTED", { session_id: "s", turn_index: 0, text_length: 1 }), 10_001],
  ];
  for (const [rule, from, late] of cases) {
    for (const by of ["tick", "record"]) {
      const { c, at } = clocked();
      c.see(from);
      at(late - 2);
      assert.deepStrictEqual(c.tick(), [], `${rule} inside its window`);
      at(late);
      const got =
        by === "tick"
          ? c.tick()
          : c.see(win("KEY_ROUTED", { key: "enter", target: "window", action: "none" }, null));
      assert.deepStrictEqual(
        got.map((b) => b.rule),
        [rule],
        `${rule} by ${by}`,
      );
      const state = got[0].context.state as { from: Rec; waited_ms: number; within_ms: number };
      assert.deepStrictEqual(state.from, from);
      assert.ok(state.waited_ms > state.within_ms);
      assert.strictEqual(got[0].window_id, from.process === "window" ? 1 : null);
    }
  }
});
