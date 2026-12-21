// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// T3 and T4 invariant tests for wait behavior around application quit.

import { test } from "node:test";
import assert from "node:assert";
import { clocked, main, win, type Broken } from "./invariants_support";

test("from the quit on, only the quit's own wait stays: a window's waits end and none opens", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  seen.push(...c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 38, last_seq: 38 })));
  at(500);
  seen.push(...c.see(main("APP_QUIT_REQUESTED", { cause: "menu" })));
  seen.push(...c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 39, last_seq: 39 })));
  at(20_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
  );
  at(46_000);
  assert.deepStrictEqual(
    c.tick().map((b) => b.rule),
    ["T3"],
    "the quit's own wait still breaks",
  );
  const late = clocked();
  late.c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 1, last_seq: 1 }));
  late.at(1_500);
  assert.deepStrictEqual(
    late.c.see(main("APP_QUIT_REQUESTED", { cause: "menu" })).map((b) => b.rule),
    ["T4"],
    "a wait late before the quit breaks",
  );
});
