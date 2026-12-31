// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Find in the transcript (sprint 745): next and previous step through the matching lines, and the
// count says which one is current.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { chrome } from "../../app/state/chrome";
import { shell } from "../../app/state/shell";
import type { PaneView } from "../../controller";
import { bufferedSignals, clearBuffer } from "../../instrumentation/signal_emitter";
import { Signal } from "../../vocabulary/signals.gen";
import {
  closeFind,
  find,
  nextMatch,
  openFind,
  previousMatch,
  setFindQuery,
  setFindScope,
} from "../find";
import { findCount } from "../FindBar";

function showRows(texts: string[]): void {
  const transcript = texts.map((text, seq) => ({ seq, text }));
  chrome.set({ focusedPane: 1 });
  shell.set({ snapshots: { 1: { transcript } as unknown as PaneView } });
}

function openWith(query: string): void {
  closeFind();
  openFind();
  setFindQuery(query);
}

function stepped(): unknown[] {
  return bufferedSignals()
    .filter((signal) => signal.name === String(Signal.FIND_STEPPED))
    .map((signal) => signal.payload);
}

void test("next and previous wrap at either end, and each step is signalled", () => {
  showRows(["a quartz", "no match", "Quartz two", "quartz three"]);
  openWith("quartz");
  clearBuffer();
  const seen: number[] = [];
  for (const step of [nextMatch, nextMatch, nextMatch, previousMatch]) {
    step();
    seen.push(find.getSnapshot().current);
  }
  assert.deepStrictEqual(seen, [1, 2, 0, 2]);
  assert.deepStrictEqual(stepped(), [
    { direction: "next", index: 1, total: 3 },
    { direction: "next", index: 2, total: 3 },
    { direction: "next", index: 0, total: 3 },
    { direction: "previous", index: 2, total: 3 },
  ]);
});

void test("a new query and a fresh open start at the first match", () => {
  showRows(["quartz one", "quartz two", "quartz three"]);
  openWith("quartz");
  nextMatch();
  assert.strictEqual(find.getSnapshot().current, 1);
  setFindQuery("quart");
  assert.strictEqual(find.getSnapshot().current, 0);
  nextMatch();
  closeFind();
  openFind();
  assert.strictEqual(find.getSnapshot().current, 0);
});

void test("opening an open find keeps it open, with its query and current match", () => {
  showRows(["quartz one", "quartz two"]);
  openWith("quartz");
  nextMatch();
  openFind();
  const { open, q, current } = find.getSnapshot();
  assert.deepStrictEqual({ open, q, current }, { open: true, q: "quartz", current: 1 });
});

void test("a new query moves the view, as a step does; the same query does not", () => {
  showRows(["quartz one", "quartz two"]);
  openWith("quartz");
  const before = find.getSnapshot().steps;
  setFindQuery("quart");
  setFindQuery("quart");
  assert.strictEqual(find.getSnapshot().steps, before + 1);
});

void test("there is no step with no match, or with the stream in scope", () => {
  showRows(["quartz one", "quartz two"]);
  openWith("absent");
  clearBuffer();
  nextMatch();
  previousMatch();
  setFindQuery("quartz");
  setFindScope("stream");
  nextMatch();
  setFindScope("transcript");
  assert.strictEqual(find.getSnapshot().current, 0);
  assert.deepStrictEqual(stepped(), []);
});

void test("the count says which of 0, 1 and 12 matches is current", () => {
  assert.strictEqual(findCount("q", "transcript", 0, 0, 0), "0 of 0");
  assert.strictEqual(findCount("q", "transcript", 1, 0, 0), "1 of 1");
  assert.strictEqual(findCount("q", "transcript", 12, 0, 2), "3 of 12");
  assert.strictEqual(findCount("q", "transcript", 2, 0, 5), "2 of 2");
  assert.strictEqual(
    findCount("", "transcript", 0, 0, 0),
    "scope: transcript — click a lens to move it",
  );
  assert.strictEqual(findCount("q", "stream", 0, 4, 0), "4 matching events · scope: stream");
});
