// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { closeSync, mkdirSync, openSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Signal } from "../../src/shared/signals.gen";
import { scratchDir } from "./scratch_folders";
import {
  fileServiceRecords,
  latestBoot,
  mainRecords,
  windowRecords,
  writtenRecords,
} from "./trace_reading";

const LINE = `${JSON.stringify({ proc_seq: 1, pane_id: null, name: "ROW", payload: { pad: "x".repeat(120) } })}\n`;
const TRACE_BYTES = 600 * 1024 * 1024;

function stateWithBoot(boot: string): string {
  const state = scratchDir("trace-reading-");
  mkdirSync(join(state, "electron", "logs", "traces", boot), { recursive: true });
  return state;
}

function stateWithTraces(boots: Record<string, Record<string, object[]>>): string {
  const state = scratchDir("trace-reading-");
  for (const [boot, files] of Object.entries(boots)) {
    const folder = join(state, "electron", "logs", "traces", boot);
    mkdirSync(folder, { recursive: true });
    for (const [file, records] of Object.entries(files))
      writeFileSync(
        join(folder, file),
        records.map((record) => `${JSON.stringify(record)}\n`).join(""),
      );
  }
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

void test("the records of a launch come from its last boot", () => {
  const state = stateWithTraces({
    "boot-1": { "main.jsonl": [{ name: "FIRST" }] },
    "boot-2": { "main.jsonl": [{ name: "SECOND" }] },
  });
  assert.equal(latestBoot(state), join(state, "electron", "logs", "traces", "boot-2"));
  assert.deepEqual(mainRecords({ state }), [{ name: "SECOND" }]);
  assert.deepEqual(writtenRecords({ state }, "main.jsonl"), [{ name: "SECOND" }]);
});

void test("fileServiceRecords joins the server's records and main's in the order of their times", () => {
  const read = { name: String(Signal.FILE_READ), wall: "2026-01-01T00:00:02Z", payload: {} };
  const listed = { name: String(Signal.FILES_LISTED), wall: "2026-01-01T00:00:01Z", payload: {} };
  const other = { name: "OTHER", wall: "2026-01-01T00:00:00Z", payload: {} };
  const state = stateWithTraces({
    "boot-1": { "server.jsonl": [read, other], "main.jsonl": [listed] },
  });
  assert.deepEqual(fileServiceRecords({ state }, [Signal.FILE_READ, Signal.FILES_LISTED]), [
    listed,
    read,
  ]);
});

void test("writtenRecords is empty when the launch wrote no such file", () => {
  assert.deepEqual(writtenRecords({ state: scratchDir("trace-reading-") }, "main.jsonl"), []);
  const state = stateWithTraces({ "boot-1": {} });
  assert.deepEqual(writtenRecords({ state }, "main.jsonl"), []);
});
