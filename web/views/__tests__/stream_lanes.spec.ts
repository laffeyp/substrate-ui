// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Meta's stream and its graph (web/views/stream_lanes.ts, sprint 288).
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import {
  connector,
  inspectorView,
  laneCells,
  laneOf,
  lensRows,
  segBox,
  sideAxis,
  sideLanes,
  streamSpans,
} from "../stream_lanes";
import { bareKind, KIND_COLOR, PLUMBING, streamRows, type RawEnvelope } from "../stream_rows";
import { eventTimes } from "../event_time";

const ENVS: RawEnvelope[] = [
  { seq: 1, kind: EnvelopeKind.SessionStarted, payload: { driver_model: "deterministic" } },
  { seq: 2, kind: EnvelopeKind.UserMessage, payload: { text: "hello", turn_index: 0 } },
  {
    seq: 3,
    kind: EnvelopeKind.TriggerFired,
    payload: { trigger_id: "on_message", starts: "model" },
  },
  {
    seq: 4,
    kind: EnvelopeKind.ProducerStarted,
    payload: { producer: { kind: "model", instance: "m1" } },
  },
  { seq: 5, kind: EnvelopeKind.ToolCall, payload: { call_id: "c1", tool: "bash", args: ["ls"] } },
  {
    seq: 6,
    kind: EnvelopeKind.ToolResult,
    payload: { call_id: "c1", tool: "bash", ok: true, output: "a.txt" },
  },
  {
    seq: 7,
    kind: EnvelopeKind.ProducerCompleted,
    payload: { producer: { kind: "model", instance: "m1" } },
  },
  {
    seq: 8,
    kind: EnvelopeKind.TriggerFired,
    payload: { trigger_id: "on_reply", starts: "return" },
  },
  { seq: 9, kind: EnvelopeKind.Returned, payload: { reason: "replied" } },
  { seq: 10, kind: EnvelopeKind.UserMessage, payload: { text: "again", turn_index: 1 } },
  { seq: 11, kind: EnvelopeKind.SessionEnded, payload: { reason: "user_end" } },
];

test("rows keep the wire kind for logic and write the kind without its prefix (F333)", () => {
  const rows = streamRows(ENVS);
  assert.deepStrictEqual(
    rows.map((r) => [r.seq, r.rawKind, r.prod, r.gist, r.lanes]),
    [
      [1, EnvelopeKind.SessionStarted, "runtime", "seed · driver deterministic", "m"],
      [2, EnvelopeKind.UserMessage, "runtime", "hello", "m"],
      [3, EnvelopeKind.TriggerFired, "runtime", "on_message fired → model", "m"],
      [4, EnvelopeKind.ProducerStarted, "runtime", "model", "m"],
      [5, EnvelopeKind.ToolCall, "model", "bash ls", "mt"],
      [6, EnvelopeKind.ToolResult, "tool · bash", "ok · a.txt", "mt"],
      [7, EnvelopeKind.ProducerCompleted, "runtime", "model", "m"],
      [8, EnvelopeKind.TriggerFired, "runtime", "on_reply fired → return", ""],
      [9, EnvelopeKind.Returned, "return", "returned · replied", ""],
      [10, EnvelopeKind.UserMessage, "runtime", "again", "m"],
      [11, EnvelopeKind.SessionEnded, "runtime", "end · user_end", "m"],
    ],
  );
  // The written kind drops the prefix the wire kind carries.
  assert.strictEqual(rows[2].kind, bareKind(EnvelopeKind.TriggerFired));
  assert.notStrictEqual(rows[2].kind, rows[2].rawKind);
  assert.strictEqual(rows[3].payload.instance, "m1");
  assert.ok(PLUMBING.has(rows[2].rawKind) && !PLUMBING.has(rows[4].rawKind));
  assert.strictEqual(KIND_COLOR[EnvelopeKind.RunFinalised], "#62676f");
});

test("spans: the model while open, a tool call to its result, the wait to the next message", () => {
  const spans = streamSpans(streamRows(ENVS));
  assert.deepStrictEqual(
    spans.model.map((s) => [s.start, s.end]),
    [[1, 11]],
  );
  assert.deepStrictEqual(
    spans.delegation.map((s) => [s.start, s.end, s.kind]),
    [[5, 6, "bash"]],
  );
  assert.deepStrictEqual(
    spans.external.map((s) => [s.start, s.end]),
    [[8, 10]],
  );
});

test("lanes, connectors and cells", () => {
  const rows = streamRows(ENVS);
  const spans = streamSpans(rows);
  const closes = new Set(spans.external.map((s) => s.end));
  assert.deepStrictEqual(rows.map(laneOf), [
    "model",
    "external",
    "model",
    "model",
    "delegation",
    "delegation",
    "model",
    "external",
    "external",
    "external",
    "model",
  ]);
  assert.deepStrictEqual(connector(rows[4], closes), { c: "#7fb3b8", l: 4, w: 12, dot: 16 });
  assert.deepStrictEqual(connector(rows[7], closes), { c: "#82a5c8", l: 4, w: 24, dot: 28 });
  assert.deepStrictEqual(connector(rows[9], closes), { c: "#82a5c8", l: 4, w: 24, dot: 4 });
  assert.deepStrictEqual(connector(rows[1], closes), { c: "#88b0d0", l: 0, w: 4, dot: 4 });
  assert.deepStrictEqual(laneCells(rows[4], spans), ["#3d5166", "#7fb3b8", "transparent"]);
});

test("a resumed session has a model span per open stretch; the side graph lists tools and turn ends", () => {
  const resumed = [...ENVS, { seq: 12, kind: EnvelopeKind.UserMessage, payload: { text: "back" } }];
  const spans = streamSpans(streamRows(resumed));
  assert.deepStrictEqual(
    spans.model.map((s) => [s.start, s.end]),
    [
      [1, 11],
      [12, 12],
    ],
  );
  assert.deepStrictEqual(
    sideLanes(streamRows(ENVS), streamSpans(streamRows(ENVS))).map((l) => [l.label, l.segs.length]),
    [
      ["model", 1],
      ["bash", 1],
      ["returned", 1],
    ],
  );
});

test("the inspector shows the record's payload as it arrived; the producer has its own line (F328)", () => {
  const rows = streamRows(ENVS);
  const view = inspectorView(rows[3], new Map());
  assert.deepStrictEqual(JSON.parse(view.payload), ENVS[3].payload);
  assert.strictEqual(view.kind, bareKind(EnvelopeKind.ProducerStarted));
  assert.strictEqual(view.producer, "runtime");
  // The lanes still read the merged payload.
  assert.strictEqual(rows[3].payload.kind, "model");
  assert.ok(!("kind" in rows[3].record));
});

test("lens rows: the app level hides plumbing, find dims the rest, the lit row, times from the record", () => {
  const timed = ENVS.map((e, at) => ({ ...e, t: 1000 + at * 0.5 }));
  const rows = streamRows(timed);
  const spans = streamSpans(rows);
  const times = eventTimes(timed);
  const all = lensRows(rows, spans, times, { sel: 5, app: false, query: "" });
  assert.strictEqual(all.length, rows.length);
  assert.deepStrictEqual(
    [all[4].sel, all[4].bg, all[4].t, all[4].line],
    [true, "#2e3138", "t+2.00s", "model · bash ls"],
  );
  assert.deepStrictEqual(all[4].cells, laneCells(rows[4], spans));
  const app = lensRows(rows, spans, times, { sel: null, app: true, query: "" });
  assert.ok(app.every((r) => !PLUMBING.has(rows.find((x) => x.seq === r.seq)!.rawKind)));
  assert.ok(app.length < all.length);
  const found = lensRows(rows, spans, times, { sel: null, app: false, query: "bash" });
  assert.deepStrictEqual(
    found.filter((r) => r.opacity === 1).map((r) => r.seq),
    [5, 6],
  );
  assert.ok(found.filter((r) => r.opacity === 1).every((r) => r.bg === "#26292e"));
});

test("the side graph's axis runs first seq to last; a segment's box is its share of it", () => {
  const rows = streamRows(ENVS);
  const axis = sideAxis(rows);
  assert.deepStrictEqual(axis, { first: 1, last: 11 });
  assert.deepStrictEqual(segBox({ from: 1, to: 11.6, base: "", seq: 1 }, axis), {
    l: "0.0%",
    w: "106.0%",
  });
  assert.deepStrictEqual(segBox({ from: 5, to: 6.6, base: "", seq: 5 }, axis), {
    l: "40.0%",
    w: "16.0%",
  });
  assert.deepStrictEqual(sideAxis([]), { first: 0, last: 1 });
  assert.deepStrictEqual(sideAxis(rows.slice(0, 1)), { first: 1, last: 2 });
});
