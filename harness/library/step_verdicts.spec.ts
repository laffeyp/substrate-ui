// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { CheckCount, CheckList } from "./step_verdicts";

function linesOf(act: () => void): string[] {
  const lines: string[] = [];
  const log = console.log;
  console.log = (line: string) => {
    lines.push(line);
  };
  try {
    act();
  } finally {
    console.log = log;
  }
  return lines;
}

void test("CheckCount prints each check and counts the ones that failed", () => {
  const checks = new CheckCount();
  const lines = linesOf(() => {
    checks.check("the socket opens", true);
    checks.check("the answer comes", false, "none in 5 ms");
  });
  assert.deepEqual(lines, ["PASS  the socket opens", "FAIL  the answer comes — none in 5 ms"]);
  assert.equal(checks.failures, 1);
});

void test("CheckCount puts the dash it was given before the detail", () => {
  const checks = new CheckCount("-");
  assert.deepEqual(
    linesOf(() => checks.check("the menu agrees", true, "12 items")),
    ["PASS  the menu agrees - 12 items"],
  );
});

void test("CheckList prints each check and keeps the words of the ones that failed", () => {
  const checks = new CheckList();
  const lines = linesOf(() => {
    checks.check(true, "the pane opens");
    checks.check(false, "the pane closes");
  });
  assert.deepEqual(lines, ["ok   the pane opens", "FAIL the pane closes"]);
  assert.deepEqual(checks.failures, ["the pane closes"]);
});
