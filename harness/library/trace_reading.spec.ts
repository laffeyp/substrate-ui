// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { closeSync, mkdirSync, openSync, writeSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { scratchDir } from "./scratch_folders";
import { windowRecords } from "./trace_reading";

const LINE = `${JSON.stringify({ proc_seq: 1, pane_id: null, name: "ROW", payload: { pad: "x".repeat(120) } })}\n`;
const TRACE_BYTES = 600 * 1024 * 1024;

function stateWithBoot(boot: string): string {
  const state = scratchDir("trace-reading-");
  mkdirSync(join(state, "electron", "logs", "traces", boot), { recursive: true });
  return state;
}

void test("windowRecords reads a 600 MB window trace without ERR_STRING_TOO_LONG", () => {
  const state = stateWithBoot("boot-1");
  const chunk = Buffer.from(LINE.repeat(Math.floor((1024 * 1024) / LINE.length)));
  const file = openSync(join(state, "electron", "logs", "traces", "boot-1", "window-1.jsonl"), "w");
  for (let written = 0; written < TRACE_BYTES; written += chunk.length) writeSync(file, chunk);
  closeSync(file);
  const records = windowRecords({ state });
  assert.ok(records.length > 3_000_000);
  assert.equal(records[0].name, "ROW");
});

void test("windowRecords names the missing boot when the launch wrote no trace", () => {
  const state = scratchDir("trace-reading-");
  assert.throws(() => windowRecords({ state }), /no boot trace under .*traces/);
  const empty = stateWithBoot("boot-1");
  assert.throws(() => windowRecords({ state: empty }), /no window-1\.jsonl in .*boot-1/);
});
