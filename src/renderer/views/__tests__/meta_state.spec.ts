// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The meta view's state (src/renderer/views/meta_state.ts, sprint 313).
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { GraphDirection, GraphMode, RevealLevel } from "../meta_state";
import {
  groupKey,
  meta,
  openGroup,
  pickSeq,
  selectSeq,
  setDir,
  setLevel,
  setMode,
  splitAfterDrag,
  SPLIT_MAX,
  SPLIT_MIN,
  toggleGroup,
} from "../meta_state";
import { clearBuffer, bufferedSignals } from "../../instrumentation/signal_emitter";
import { SeqSelectedHow, Signal } from "../../vocabulary/signals.gen";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";

test("leaving the stream resets the direction to down; the stream keeps it", () => {
  setMode(GraphMode.Stream, 1, null);
  setDir(GraphDirection.Side, 1);
  setMode(GraphMode.Stream, 1, null);
  assert.strictEqual(meta.getSnapshot().dir, GraphDirection.Side);
  setMode(GraphMode.Structure, 1, null);
  assert.deepStrictEqual(
    [meta.getSnapshot().mode, meta.getSnapshot().dir],
    [GraphMode.Structure, GraphDirection.Down],
  );
});

test("a pick toggles the seq; a select sets it", () => {
  selectSeq(null, 1, SeqSelectedHow.LANGUAGE_ROW);
  pickSeq(4, 1, SeqSelectedHow.STREAM_ROW);
  assert.strictEqual(meta.getSnapshot().sel, 4);
  pickSeq(4, 1, SeqSelectedHow.STREAM_ROW);
  assert.strictEqual(meta.getSnapshot().sel, null);
  selectSeq(7, 1, SeqSelectedHow.LANGUAGE_ROW);
  selectSeq(7, 1, SeqSelectedHow.LANGUAGE_ROW);
  assert.strictEqual(meta.getSnapshot().sel, 7);
});

test("each change of direction, level or lit seq is written once, in its pane; a set to the value shown writes none", () => {
  setMode(GraphMode.Stream, 2, null);
  setDir(GraphDirection.Down, 2);
  setLevel(RevealLevel.All, 2);
  selectSeq(null, 2, SeqSelectedHow.LANGUAGE_ROW);
  clearBuffer();
  setDir(GraphDirection.Side, 2);
  setDir(GraphDirection.Side, 2);
  setLevel(RevealLevel.App, 2);
  setLevel(RevealLevel.App, 2);
  pickSeq(9, 2, SeqSelectedHow.SIDE_GRAPH);
  pickSeq(9, 2, SeqSelectedHow.SIDE_GRAPH);
  selectSeq(null, 2, SeqSelectedHow.LANGUAGE_KEY);
  const got = bufferedSignals().map((r) => [r.name, r.pane_id, r.payload]);
  assert.deepStrictEqual(got, [
    [Signal.STREAM_DIRECTION_SET, 2, { direction: "side" }],
    [Signal.STREAM_LEVEL_SET, 2, { level: "app" }],
    [Signal.SEQ_SELECTED, 2, { seq: 9, how: "side_graph" }],
    [Signal.SEQ_SELECTED, 2, { seq: null, how: "side_graph" }],
  ]);
});

void test("a delta group opens and folds per pane; opening an open group writes nothing", () => {
  clearBuffer();
  toggleGroup(12, EnvelopeKind.ModelThinking, 3);
  assert.ok(meta.getSnapshot().open.has(groupKey(3, 12)));
  assert.ok(!meta.getSnapshot().open.has(groupKey(4, 12)));
  openGroup(12, EnvelopeKind.ModelThinking, 3);
  toggleGroup(12, EnvelopeKind.ModelThinking, 3);
  openGroup(40, EnvelopeKind.ModelReplyFragment, 3);
  assert.ok(!meta.getSnapshot().open.has(groupKey(3, 12)));
  const got = bufferedSignals().map((record) => [record.name, record.pane_id, record.payload]);
  assert.deepStrictEqual(got, [
    [Signal.STREAM_GROUP_TOGGLED, 3, { kind: "model_thinking", open: true }],
    [Signal.STREAM_GROUP_TOGGLED, 3, { kind: "model_thinking", open: false }],
    [Signal.STREAM_GROUP_TOGGLED, 3, { kind: "model_reply_fragment", open: true }],
  ]);
});

test("the split follows the drag in proportion and stays within its bounds", () => {
  assert.ok(Math.abs(splitAfterDrag(1.15, 100, 1000) - 1.365) < 1e-9);
  assert.strictEqual(splitAfterDrag(1, 30, 100), splitAfterDrag(1, 30, 300));
  assert.strictEqual(splitAfterDrag(2.9, 1000, 1000), SPLIT_MAX);
  assert.strictEqual(splitAfterDrag(0.6, -1000, 1000), SPLIT_MIN);
});
