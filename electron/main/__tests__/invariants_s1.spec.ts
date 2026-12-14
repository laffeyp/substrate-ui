// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// S1 invariant tests for the required boot record as a stream’s first record.

import { test } from "node:test";
import assert from "node:assert";
import { createChecker, main, started, win } from "./invariants_support";

test("S1: a stream whose first record is not its boot record", () => {
  assert.deepStrictEqual(
    createChecker()
      .see(main("TRACE_OPENED", { process: "main" }))
      .map((b) => b.rule),
    ["S1"],
  );
  const c = started();
  assert.deepStrictEqual(
    c.see(win("PANE_OPENED", { pane_id: 1, cause: "start" }, 1, 2)).map((b) => b.rule),
    ["S1"],
  );
});
