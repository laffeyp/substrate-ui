// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 724: the stream index (src/renderer/views/stream_index_view.ts) answers as the
// whole-record functions it replaced did. Every case grows one envelope array in place by random
// batches, as the controller does, and after each batch compares the index with `streamRows`,
// `streamSpans`, `eventTimes`, `laneCells`, `connector`, `lensRows`, `sideLanes` and `sideAxis` run
// over a copy of the whole array.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { connector, laneCells, lensRows, sideAxis, sideLanes, streamSpans } from "../stream_lanes";
import { findText, PLUMBING, streamRows, type RawEnvelope } from "../stream_rows";
import { StreamIndex, streamIndexFor } from "../stream_index_view";
import { eventTimes } from "../event_time";

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const KINDS = [
  EnvelopeKind.SessionStarted,
  EnvelopeKind.UserMessage,
  EnvelopeKind.TriggerFired,
  EnvelopeKind.TriggerFired,
  EnvelopeKind.ProducerStarted,
  EnvelopeKind.ProducerStarted,
  EnvelopeKind.ProducerCompleted,
  EnvelopeKind.ProducerCompleted,
  EnvelopeKind.ToolCall,
  EnvelopeKind.ToolCall,
  EnvelopeKind.ToolResult,
  EnvelopeKind.ToolResult,
  EnvelopeKind.Returned,
  EnvelopeKind.Park,
  EnvelopeKind.ModelReply,
  EnvelopeKind.ToolProgress,
  EnvelopeKind.SessionEnded,
  EnvelopeKind.FinalAnswer,
  EnvelopeKind.RunStarted,
  EnvelopeKind.LanguageProfile,
];

function envelope(seq: number, rand: () => number): RawEnvelope {
  const kind = KINDS[Math.floor(rand() * KINDS.length)];
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];
  const producerKind = pick(["model", "bash", "return", "delegate", "park"]);
  const instance = pick(["m1", "m2", "b1", "d1", "r1"]);
  const payload: Record<string, unknown> = {
    call_id: pick(["c1", "c2", "c3"]),
    tool: pick(["bash", "delegate", "read_file", "grep"]),
    starts: pick(["model", "return", "park", "bash"]),
    args: ["a", "b"],
    ok: rand() < 0.8,
    output: "out " + seq,
    text: "text " + seq,
    reason: "replied",
    turn_index: Math.floor(seq / 9),
    producer: { kind: producerKind, instance },
  };
  const env: RawEnvelope = { seq, kind, payload };
  if (rand() < 0.9) env.t = 1000 + seq * 0.37 + rand();
  if (rand() < 0.2) env.producer = { kind: producerKind, instance };
  return env;
}

function same<T>(actual: T, expected: T, what: string): void {
  assert.deepStrictEqual(actual, expected, what);
}

function check(
  index: StreamIndex,
  envs: readonly RawEnvelope[],
  rand: () => number,
  label: string,
): void {
  const copy = [...envs];
  const rows = streamRows(copy);
  const spans = streamSpans(rows);
  same(index.rows, rows, `${label}: rows`);
  same(new Map(index.times), eventTimes(copy), `${label}: times`);
  const closes = new Set(spans.external.map((s) => s.end));
  for (const row of rows) {
    same(index.cellsFor(row), laneCells(row, spans), `${label}: cells at seq ${row.seq}`);
    same(index.connectorFor(row), connector(row, closes), `${label}: connector at seq ${row.seq}`);
  }
  same(index.sideLanes(), sideLanes(rows, spans), `${label}: side lanes`);
  same(index.axis(), sideAxis(rows), `${label}: axis`);
  const sel = rows.length ? rows[Math.floor(rand() * rows.length)].seq : null;
  const query = ["", "model", "bash", "text"][Math.floor(rand() * 4)];
  for (const app of [false, true]) {
    const input = { sel, app, query };
    const expected = lensRows(rows, spans, eventTimes(copy), input);
    const actual = Array.from({ length: index.shownCount(app) }, (_, i) =>
      index.lensRow(index.shownRow(app, i), input),
    );
    same(actual, expected, `${label}: lens rows, app ${app}`);
    for (let i = 0; i < expected.length; i++)
      assert.strictEqual(
        index.shownPosition(app, expected[i].seq),
        i,
        `${label}: position of seq ${expected[i].seq}`,
      );
  }
  const hidden = rows.find((r) => PLUMBING.has(r.rawKind));
  if (hidden)
    assert.strictEqual(
      index.shownPosition(true, hidden.seq),
      -1,
      `${label}: a hidden row has no position`,
    );
  assert.strictEqual(index.shownPosition(false, -999), -1);
  if (query)
    assert.strictEqual(
      index.matches(query),
      rows.filter((r) => findText(r).includes(query)).length,
      `${label}: matches`,
    );
}

void test("the index equals the whole-record functions after every batch of a growing array", () => {
  for (let seed = 1; seed <= 24; seed++) {
    const rand = rng(seed);
    const envs: RawEnvelope[] = [];
    const index = new StreamIndex();
    let seq = 0;
    for (let batch = 0; batch < 8; batch++) {
      const count = 1 + Math.floor(rand() * 30);
      for (let i = 0; i < count; i++) envs.push(envelope(seq++, rand));
      index.sync(envs);
      check(index, envs, rand, `seed ${seed} batch ${batch}`);
    }
  }
});

void test("the index starts over when the array is another one, and is shared by every reader of one array", () => {
  const rand = rng(99);
  const a: RawEnvelope[] = Array.from({ length: 40 }, (_, i) => envelope(i, rand));
  const first = streamIndexFor(a);
  assert.strictEqual(streamIndexFor(a), first, "one index for one array");
  const b: RawEnvelope[] = Array.from({ length: 25 }, (_, i) => envelope(i, rand));
  const second = streamIndexFor(b);
  assert.notStrictEqual(second, first);
  check(second, b, rand, "another array");
  a.push(envelope(40, rand));
  assert.strictEqual(
    streamIndexFor(a).rows.length,
    41,
    "a grown array is read from where the index stopped",
  );
  const shorter = new StreamIndex();
  shorter.sync(a);
  const kept = a.splice(10);
  assert.ok(kept.length > 0);
  shorter.sync(a);
  check(shorter, a, rand, "the same array cut short");
});

void test("a cell is found by a binary search over a long run of nested spans", () => {
  const envs: RawEnvelope[] = [{ seq: 0, kind: EnvelopeKind.SessionStarted, payload: {} }];
  for (let i = 0; i < 3000; i++)
    envs.push({
      seq: 1 + i,
      kind: EnvelopeKind.ToolCall,
      payload: { call_id: `c${i}`, tool: "bash" },
    });
  for (let i = 2999; i >= 0; i--)
    envs.push({
      seq: 3001 + (2999 - i),
      kind: EnvelopeKind.ToolResult,
      payload: { call_id: `c${i}`, tool: "bash", ok: true },
    });
  const index = new StreamIndex();
  index.sync(envs);
  const rows = streamRows(envs);
  const spans = streamSpans(rows);
  for (const row of rows.filter((_, i) => i % 97 === 0))
    same(index.cellsFor(row), laneCells(row, spans), `cells at seq ${row.seq}`);
  same(index.sideLanes(), sideLanes(rows, spans), "side lanes");
});

void test("consecutive deltas of one kind are one entry until opened, at both levels", () => {
  const kinds = [
    EnvelopeKind.UserMessage,
    EnvelopeKind.ModelThinking,
    EnvelopeKind.ModelThinking,
    EnvelopeKind.TriggerFired,
    EnvelopeKind.ModelThinking,
    EnvelopeKind.ModelReplyFragment,
    EnvelopeKind.ModelReplyFragment,
    EnvelopeKind.ModelReplyFragment,
    EnvelopeKind.ModelReply,
    EnvelopeKind.ToolProgress,
  ];
  const envs: RawEnvelope[] = kinds.map((kind, seq) => ({ seq, kind, payload: {} }));
  const index = new StreamIndex();
  index.sync(envs);
  const shown = (app: boolean, open: ReadonlySet<number>) =>
    Array.from({ length: index.shownCountIn(app, open) }, (_, at) => {
      const entry = index.shownEntry(app, at, open);
      return entry.group ? `${entry.row.seq}x${entry.group.size}` : String(entry.row.seq);
    });
  const none = new Set<number>();
  same(shown(false, none), ["0", "1x2", "3", "4", "5x3", "8", "9"], "all, folded");
  same(shown(true, none), ["0", "1x3", "5x3", "8", "9"], "app, folded");
  const five = new Set([5]);
  same(shown(true, five), ["0", "1x3", "5x3", "5", "6", "7", "8", "9"], "app, one group open");
  assert.strictEqual(index.positionIn(true, 8, none), 3);
  assert.strictEqual(index.positionIn(true, 6, none), -1, "a folded delta has no position");
  assert.strictEqual(index.positionIn(true, 6, five), 4);
  assert.strictEqual(index.foldedHead(true, 4, none)?.seq, 1, "seq 4 folds under seq 1 at app");
  assert.strictEqual(index.foldedHead(false, 4, none), null, "seq 4 stands alone at all");
  assert.strictEqual(index.foldedHead(true, 6, five), null, "an open group folds nothing");
  envs.push({ seq: 10, kind: EnvelopeKind.ToolProgress, payload: {} });
  index.sync(envs);
  same(shown(true, none), ["0", "1x3", "5x3", "8", "9x2"], "a growing group stays one entry");
});
