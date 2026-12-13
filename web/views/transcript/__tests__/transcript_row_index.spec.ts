// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 723: the windowed transcript's row index answers as the whole-transcript scan it replaced
// did. The scan below is sprint 529's `computeVisibleRange` as it stood (TranscriptView.tsx before
// this sprint); every case runs both and compares.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import type { TranscriptRow } from "../../../controller";
import { EnvelopeKind } from "../../../vocabulary/envelope_kinds.gen";
import {
  HeightTree,
  RowIndex,
  estimateHeight,
  keyForRow,
  type VisibleRange,
} from "../transcript_row_index";

const OVERSCAN = 8;

/** Sprint 529's computeVisibleRange, as it stood, split into helpers only to keep each function's
 * complexity in bounds. */
function scan(
  rows: TranscriptRow[],
  heightCache: Map<string, number>,
  scrollTop: number,
  viewportHeight: number,
): VisibleRange {
  if (rows.length === 0)
    return { startIndex: 0, endIndex: -1, topSpacerHeight: 0, bottomSpacerHeight: 0 };
  const heightOf = (row: TranscriptRow): number =>
    heightCache.get(keyForRow(row)) ?? estimateHeight(row);
  let accum = 0;
  let firstVisible = 0;
  for (let i = 0; i < rows.length; i++) {
    const ht = heightOf(rows[i]);
    if (accum + ht > scrollTop) {
      firstVisible = i;
      break;
    }
    accum += ht;
    if (i === rows.length - 1) firstVisible = i;
  }
  let lastVisible = firstVisible;
  let runningTop = accum;
  for (
    let i = firstVisible;
    i < rows.length &&
    ((lastVisible = i), (runningTop += heightOf(rows[i])), runningTop < scrollTop + viewportHeight);
    i++
  ) {
    /* the viewport's rows */
  }
  const startIndex = Math.max(0, firstVisible - OVERSCAN);
  const endIndex = Math.min(rows.length - 1, lastVisible + OVERSCAN);
  const sum = (from: number, to: number): number =>
    rows.slice(from, to).reduce((total, row) => total + heightOf(row), 0);
  return {
    startIndex,
    endIndex,
    topSpacerHeight: sum(0, startIndex),
    bottomSpacerHeight: sum(endIndex + 1, rows.length),
  };
}

// A deterministic generator, so a failure names its case.
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function row(seq: number, kind: string, extra: Partial<TranscriptRow> = {}): TranscriptRow {
  return {
    seq,
    kind,
    role: kind === EnvelopeKind.ToolCall || kind === EnvelopeKind.ToolResult ? "tool" : "model",
    text: `row ${seq}`,
    ...extra,
  };
}

function makeTranscript(count: number, rand: () => number, from = 0): TranscriptRow[] {
  const out: TranscriptRow[] = [];
  for (let i = 0; i < count; i++) {
    const seq = from + i;
    const pick = rand();
    if (pick < 0.25)
      out.push(row(seq, EnvelopeKind.ToolCall, { callId: `c${seq}`, callKey: `c${seq}@${seq}` }));
    else if (pick < 0.5)
      out.push(
        row(seq, EnvelopeKind.ToolResult, {
          callId: `c${seq - 1}`,
          callKey: `c${seq - 1}@${seq - 1}`,
        }),
      );
    else out.push(row(seq, EnvelopeKind.ModelReply));
  }
  return out;
}

/** A measured row: the index takes the height at every position the key names, as the row observer
 * does for the rows drawn. */
function note(index: RowIndex, key: string, height: number): void {
  index.rows.forEach((r, at) => {
    if (keyForRow(r) === key) index.setHeight(at, height);
  });
}

const drawn = (transcript: TranscriptRow[]) =>
  transcript.filter((r) => r.kind !== EnvelopeKind.ToolResult);
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a));
function sameRange(got: VisibleRange, want: VisibleRange, label: string): void {
  assert.strictEqual(got.startIndex, want.startIndex, `${label}: startIndex`);
  assert.strictEqual(got.endIndex, want.endIndex, `${label}: endIndex`);
  assert.ok(
    close(got.topSpacerHeight, want.topSpacerHeight),
    `${label}: top spacer ${got.topSpacerHeight} against ${want.topSpacerHeight}`,
  );
  assert.ok(
    close(got.bottomSpacerHeight, want.bottomSpacerHeight),
    `${label}: bottom spacer ${got.bottomSpacerHeight} against ${want.bottomSpacerHeight}`,
  );
}

void test("the Fenwick tree's prefix sums and first-beyond match a plain scan", () => {
  const rand = rng(7);
  for (let round = 0; round < 40; round++) {
    const tree = new HeightTree();
    const plain: number[] = [];
    const n = 1 + Math.floor(rand() * 300);
    for (let i = 0; i < n; i++) {
      const height = Math.floor(rand() * 5) === 0 ? 0 : 10 + rand() * 90;
      tree.append(height);
      plain.push(height);
    }
    for (let k = 0; k < 40; k++) {
      const at = Math.floor(rand() * n);
      const height = rand() * 120;
      tree.set(at, height);
      plain[at] = height;
    }
    for (let k = 0; k <= n; k++)
      assert.ok(
        close(
          tree.prefix(k),
          plain.slice(0, k).reduce((a, b) => a + b, 0),
        ),
        `prefix ${k} of ${n}`,
      );
    for (let k = 0; k < 60; k++) {
      const offset = rand() * (plain.reduce((a, b) => a + b, 0) + 50) - 10;
      let want = n - 1;
      let acc = 0;
      for (let i = 0; i < n; i++) {
        if (acc + plain[i] > offset) {
          want = i;
          break;
        }
        acc += plain[i];
      }
      assert.strictEqual(tree.firstBeyond(offset), want, `firstBeyond ${offset} of ${n}`);
    }
  }
});

void test("the visible range equals the whole-transcript scan over random transcripts, scrolls and measurements", () => {
  const rand = rng(11);
  for (let round = 0; round < 60; round++) {
    const transcript = makeTranscript(1 + Math.floor(rand() * 400), rand);
    const measured = new Map<string, number>();
    const index = new RowIndex(measured);
    for (const r of drawn(transcript))
      if (rand() < 0.5) measured.set(keyForRow(r), 20 + rand() * 300);
    index.sync(transcript);
    // Rows measured after they were indexed.
    for (const r of drawn(transcript))
      if (rand() < 0.3) {
        const height = 20 + rand() * 300;
        measured.set(keyForRow(r), height);
        note(index, keyForRow(r), height);
      }
    const rows = drawn(transcript);
    assert.deepStrictEqual(index.rows, rows);
    const total = rows.reduce((a, r) => a + (measured.get(keyForRow(r)) ?? estimateHeight(r)), 0);
    for (let k = 0; k < 30; k++) {
      const scrollTop = rand() < 0.2 ? total + rand() * 100 : rand() * total;
      const viewport = 100 + rand() * 900;
      sameRange(
        index.visibleRange(scrollTop, viewport),
        scan(rows, measured, scrollTop, viewport),
        `round ${round} scrollTop ${scrollTop}`,
      );
    }
  }
});

void test("rows appended in place are read from where the index stopped, and equal a rebuild", () => {
  const rand = rng(23);
  const transcript: TranscriptRow[] = [];
  const measured = new Map<string, number>();
  const index = new RowIndex(measured);
  let seq = 0;
  for (let frame = 0; frame < 80; frame++) {
    const grown = makeTranscript(1 + Math.floor(rand() * 6), rand, seq);
    seq += grown.length;
    transcript.push(...grown);
    index.sync(transcript);
    if (frame % 7 === 0)
      for (const r of drawn(transcript).slice(-3)) {
        const height = 30 + rand() * 90;
        measured.set(keyForRow(r), height);
        note(index, keyForRow(r), height);
      }
    const fresh = new RowIndex(measured);
    fresh.sync(transcript);
    assert.deepStrictEqual(index.rows, fresh.rows);
    assert.ok(close(index.totalHeight(), fresh.totalHeight()), `frame ${frame}: total height`);
    const scrollTop = rand() * 4000;
    sameRange(
      index.visibleRange(scrollTop, 700),
      fresh.visibleRange(scrollTop, 700),
      `frame ${frame}`,
    );
    sameRange(
      index.visibleRange(scrollTop, 700),
      scan(drawn(transcript), measured, scrollTop, 700),
      `frame ${frame} against the scan`,
    );
  }
});

void test("a replaced transcript array starts the index over", () => {
  const rand = rng(5);
  const measured = new Map<string, number>();
  const index = new RowIndex(measured);
  index.sync(makeTranscript(50, rand));
  const next = makeTranscript(20, rand, 1000);
  index.sync(next);
  assert.deepStrictEqual(index.rows, drawn(next));
  index.sync([]);
  assert.strictEqual(index.rows.length, 0);
  assert.deepStrictEqual(index.visibleRange(0, 500), {
    startIndex: 0,
    endIndex: -1,
    topSpacerHeight: 0,
    bottomSpacerHeight: 0,
  });
});

void test("takeFolded gives each tool result once while the array grows, and all of them for another array", () => {
  const rand = rng(3);
  const transcript = makeTranscript(30, rand);
  const index = new RowIndex(new Map());
  const first = index.takeFolded(transcript);
  assert.deepStrictEqual(
    first.map((r) => r.seq),
    transcript.filter((r) => r.kind === EnvelopeKind.ToolResult).map((r) => r.seq),
  );
  assert.deepStrictEqual(index.takeFolded(transcript), []);
  transcript.push(...makeTranscript(10, rand, 30));
  assert.deepStrictEqual(
    index.takeFolded(transcript).map((r) => r.seq),
    transcript
      .slice(30)
      .filter((r) => r.kind === EnvelopeKind.ToolResult)
      .map((r) => r.seq),
  );
  const replaced = transcript.slice();
  assert.strictEqual(
    index.takeFolded(replaced).length,
    replaced.filter((r) => r.kind === EnvelopeKind.ToolResult).length,
  );
});

void test("two rows with one key take one measured height", () => {
  const measured = new Map<string, number>();
  const index = new RowIndex(measured);
  const transcript = [
    row(1, EnvelopeKind.ModelReply, { callKey: "k" }),
    row(2, EnvelopeKind.ModelReply, { callKey: "k" }),
    row(3, EnvelopeKind.ModelReply),
  ];
  index.sync(transcript);
  measured.set("k", 100);
  note(index, "k", 100);
  sameRange(index.visibleRange(150, 10), scan(transcript, measured, 150, 10), "duplicate keys");
});

void test("a long run of rows is put into the tree in one build, and totalHeight is the sum of every height", () => {
  const rand = rng(41);
  for (const count of [1, 60, 65, 300, 4000]) {
    const transcript = makeTranscript(count, rand);
    const measured = new Map<string, number>();
    const bulk = new RowIndex(measured);
    bulk.sync(transcript);
    const oneByOne = new RowIndex(measured);
    for (let i = 1; i <= transcript.length; i++) oneByOne.sync(transcript.slice(0, i));
    assert.deepStrictEqual(bulk.rows, oneByOne.rows);
    assert.ok(
      close(
        bulk.totalHeight(),
        drawn(transcript).reduce((a, r) => a + estimateHeight(r), 0),
      ),
      `total of ${count}`,
    );
    for (const scrollTop of [0, 1234, 99999])
      sameRange(
        bulk.visibleRange(scrollTop, 600),
        oneByOne.visibleRange(scrollTop, 600),
        `${count} rows, scrollTop ${scrollTop}`,
      );
  }
  // A long run after rows already indexed, with heights set between.
  const first = makeTranscript(200, rand);
  const index = new RowIndex(new Map());
  index.sync(first);
  index.setHeight(5, 333);
  const grown = first;
  grown.push(...makeTranscript(500, rand, 200));
  index.sync(grown);
  const want = drawn(grown).map((r, i) => (i === 5 ? 333 : estimateHeight(r)));
  assert.ok(
    close(
      index.totalHeight(),
      want.reduce((a, b) => a + b, 0),
    ),
  );
  const last = index.visibleRange(Number.MAX_SAFE_INTEGER, 0);
  assert.strictEqual(last.endIndex, want.length - 1);
  assert.ok(
    close(
      last.topSpacerHeight,
      want.slice(0, last.startIndex).reduce((a, b) => a + b, 0),
    ),
  );
});

void test("a measured height is read for a row that comes after it was measured, as a rebuild reads it", () => {
  const measured = new Map<string, number>([["seq:3", 77]]);
  const index = new RowIndex(measured);
  const rows = [row(3, EnvelopeKind.ModelReply), row(4, EnvelopeKind.ModelReply)];
  index.sync(rows);
  assert.ok(close(index.totalHeight(), 77 + estimateHeight(rows[1])));
});
