// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 723: what the windowed transcript (TranscriptView.tsx, sprint 529) keeps between renders,
// so a frame that appends a few rows costs the same at 190,000 rows as at 190. Before, each render
// filtered the whole transcript, rebuilt a seq-to-key map of every row and summed row heights from
// the top three times (`computeVisibleRange`): 186 ms of a 174 ms frame's profile at 193,605
// envelopes (runs/packaged/stage-7-fold-cost/profile_before_193605.log).
//
// `RowIndex` reads the controller's transcript array, which grows in place
// (web/controller/run_controller.ts), only from where it stopped, and starts over when the
// controller replaces the array. It holds the rows that are drawn (a tool result is drawn inside
// its call's card, not as a row), their keys, and a Fenwick tree of their heights, so the first row
// at a scroll offset, the height above a row and the height below it are each found in O(log n).
//
// Sprint 724: the index is no longer built row by row with two maps of every row. Card 676 left
// `sync` walking every row on a pane's first mount (a Map entry for every seq and for every key, 21
// ms for 134,800 drawn rows, a 33 ms worst frame at 193,605 envelopes against 10 ms at 37,606). A
// row's key and height are now looked up only for the rows drawn (the caller names them to
// `setHeight`), the heights of a long backlog are put into the tree in one linear build, and a row
// never measured takes its estimate without a lookup. `totalHeight()` is the sum of all heights,
// which the first mount reads instead of rebuilding it from the last window.

import type { TranscriptRow } from "../../controller";
import { isToolResultRow } from "../../controller";

export interface VisibleRange {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

/** The fewest heights `appendAll` builds the tree again for. */
const BULK_MIN = 64;

/** Row heights with prefix sums: `set`, `append`, `prefix` and `firstBeyond` are O(log n). */
export class HeightTree {
  private values: number[] = [];
  /** 1-based Fenwick tree: tree[i] is the sum of the `i & -i` values ending at index i - 1. */
  private tree: number[] = [0];

  get length(): number {
    return this.values.length;
  }

  reset(): void {
    this.values.length = 0;
    this.tree.length = 1;
  }

  heightAt(index: number): number {
    return this.values[index];
  }

  append(height: number): void {
    this.values.push(height);
    const i = this.values.length;
    let sum = height;
    for (let step = 1; step < (i & -i); step <<= 1) sum += this.tree[i - step];
    this.tree.push(sum);
  }

  /** Appends every height. A run that is long and at least half the heights held is put in with one
   *  linear build of the tree (each entry added to the one that covers it), where `append` costs
   *  O(log n) a height. A smaller run, such as a frame's rows while a long record folds, is
   *  appended one by one: building the whole tree again for each frame allocated 3 GB over a fold
   *  and left the collector working long after it (a frame at 193,605 envelopes cost 20 ms against
   *  6). */
  appendAll(heights: readonly number[]): void {
    if (heights.length <= BULK_MIN || heights.length * 2 < this.values.length) {
      for (const height of heights) this.append(height);
      return;
    }
    for (const height of heights) this.values.push(height);
    const n = this.values.length;
    // The array grows by push: setting its length far past its capacity turns it into a dictionary,
    // and every later read and write of the tree is then a hash lookup (a frame at 193,605
    // envelopes cost 20 ms against 6 ms).
    this.tree.length = 1;
    for (let i = 1; i <= n; i++) this.tree.push(this.values[i - 1]);
    for (let i = 1; i <= n; i++) {
      const parent = i + (i & -i);
      if (parent <= n) this.tree[parent] += this.tree[i];
    }
  }

  set(index: number, height: number): void {
    const delta = height - this.values[index];
    if (delta === 0) return;
    this.values[index] = height;
    for (let i = index + 1; i < this.tree.length; i += i & -i) this.tree[i] += delta;
  }

  /** The sum of the first `count` heights. */
  prefix(count: number): number {
    let sum = 0;
    for (let i = count; i > 0; i -= i & -i) sum += this.tree[i];
    return sum;
  }

  /** The smallest index whose height ends past `offset` (prefix(i + 1) > offset); the last index
   * when none does. */
  firstBeyond(offset: number): number {
    const n = this.values.length;
    let pos = 0;
    let rest = offset;
    let top = 1;
    while (top * 2 <= n) top *= 2;
    for (let step = top; step > 0; step >>= 1) {
      const next = pos + step;
      if (next <= n && this.tree[next] <= rest) {
        pos = next;
        rest -= this.tree[next];
      }
    }
    return Math.min(pos, n - 1);
  }
}

export function keyForRow(row: TranscriptRow): string {
  const id = row.callKey ?? row.callId;
  if (id) return id;
  return "seq:" + row.seq;
}

const EST_TEXT_HEIGHT = 48;
const EST_TOOL_HEIGHT = 200;
export function estimateHeight(row: TranscriptRow): number {
  return row.role === "tool" ? EST_TOOL_HEIGHT : EST_TEXT_HEIGHT;
}

const OVERSCAN = 8;

export class RowIndex {
  /** The drawn rows, in order. The same array for as long as the source is. */
  readonly rows: TranscriptRow[] = [];
  private readonly heights = new HeightTree();
  private source: readonly TranscriptRow[] | null = null;
  private read = 0;
  /** `source` read so far by `takeFolded`. */
  private foldedRead = 0;
  private foldedSource: readonly TranscriptRow[] | null = null;

  constructor(private readonly measured: ReadonlyMap<string, number>) {}

  /** Brings the index up to `source`: the rows appended since the last call, or all of them when
   *  `source` is another array than the last. */
  sync(source: readonly TranscriptRow[]): void {
    if (source !== this.source || source.length < this.read) this.reset(source);
    if (this.read === source.length) return;
    const heights: number[] = [];
    // A height is measured for a row once it is drawn, so a pane that never drew a row has none to
    // look up.
    const looked = this.measured.size > 0;
    for (let i = this.read; i < source.length; i++) {
      const row = source[i];
      if (isToolResultRow(row)) continue;
      this.rows.push(row);
      heights.push((looked ? this.measured.get(keyForRow(row)) : undefined) ?? estimateHeight(row));
    }
    this.heights.appendAll(heights);
    this.read = source.length;
  }

  private reset(source: readonly TranscriptRow[]): void {
    this.rows.length = 0;
    this.heights.reset();
    this.source = source;
    this.read = 0;
  }

  /** A drawn row's height was measured: the row at `index` takes it. */
  setHeight(index: number, height: number): void {
    if (index >= 0 && index < this.rows.length) this.heights.set(index, height);
  }

  /** The height of every row together. */
  totalHeight(): number {
    return this.heights.prefix(this.rows.length);
  }

  /** The tool results of `source` not read before, in order (all of them when `source` is another
   *  array). The caller dedupes by seq, as a result already counted is not counted again. */
  takeFolded(source: readonly TranscriptRow[]): TranscriptRow[] {
    if (source !== this.foldedSource || source.length < this.foldedRead) {
      this.foldedSource = source;
      this.foldedRead = 0;
    }
    const out: TranscriptRow[] = [];
    for (let i = this.foldedRead; i < source.length; i++)
      if (isToolResultRow(source[i])) out.push(source[i]);
    this.foldedRead = source.length;
    return out;
  }

  /** The rows near the viewport and the spacers for the rest (sprint 529's window). */
  visibleRange(scrollTop: number, viewportHeight: number): VisibleRange {
    const n = this.rows.length;
    if (n === 0) return { startIndex: 0, endIndex: -1, topSpacerHeight: 0, bottomSpacerHeight: 0 };
    const firstVisible = this.heights.firstBeyond(scrollTop);
    let lastVisible = firstVisible;
    let runningTop = this.heights.prefix(firstVisible);
    for (let i = firstVisible; i < n; i++) {
      lastVisible = i;
      runningTop += this.heights.heightAt(i);
      if (runningTop >= scrollTop + viewportHeight) break;
    }
    const startIndex = Math.max(0, firstVisible - OVERSCAN);
    const endIndex = Math.min(n - 1, lastVisible + OVERSCAN);
    const topSpacerHeight = this.heights.prefix(startIndex);
    const bottomSpacerHeight = this.heights.prefix(n) - this.heights.prefix(endIndex + 1);
    return { startIndex, endIndex, topSpacerHeight, bottomSpacerHeight };
  }
}
