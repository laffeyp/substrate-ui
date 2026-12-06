// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 723: what the windowed transcript (Transcript.tsx, sprint 529) keeps between renders, so a frame that appends
// a few rows costs the same at 190,000 rows as at 190. Before, each render filtered the whole transcript, rebuilt a
// seq-to-key map of every row and summed row heights from the top three times (`computeVisibleRange`): 186 ms of a
// 174 ms frame's profile at 193,605 envelopes (runs/packaged/stage-7-fold-cost/profile_before_193605.log).
//
// `RowIndex` reads the controller's transcript array, which grows in place (web/vm/session_controller.ts), only from
// where it stopped, and starts over when the controller replaces the array. It holds the rows that are drawn (a tool
// result is drawn inside its call's card, not as a row), their keys, and a Fenwick tree of their heights, so the first
// row at a scroll offset, the height above a row and the height below it are each found in O(log n).

import type { TranscriptRow } from "../../vm";
import { isToolResultRow } from "../../vm";

export interface VisibleRange {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

/** Row heights with prefix sums: `set`, `append`, `prefix` and `firstBeyond` are O(log n). */
export class HeightTree {
  private values: number[] = [];
  /** 1-based Fenwick tree: tree[i] is the sum of the `i & -i` values ending at index i - 1. */
  private tree: number[] = [0];

  get length(): number { return this.values.length; }

  reset(): void {
    this.values.length = 0;
    this.tree.length = 1;
  }

  heightAt(index: number): number { return this.values[index]; }

  append(height: number): void {
    this.values.push(height);
    const i = this.values.length;
    let sum = height;
    for (let step = 1; step < (i & -i); step <<= 1) sum += this.tree[i - step];
    this.tree.push(sum);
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

  /** The smallest index whose height ends past `offset` (prefix(i + 1) > offset); the last index when none does. */
  firstBeyond(offset: number): number {
    const n = this.values.length;
    let pos = 0;
    let rest = offset;
    let top = 1;
    while (top * 2 <= n) top *= 2;
    for (let step = top; step > 0; step >>= 1) {
      const next = pos + step;
      if (next <= n && this.tree[next] <= rest) { pos = next; rest -= this.tree[next]; }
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
  /** seq of a drawn row to its key, for the scroll anchor's registerRow. */
  readonly seqToKey = new Map<number, string>();
  private readonly heights = new HeightTree();
  private readonly at = new Map<string, number | number[]>();
  private source: readonly TranscriptRow[] | null = null;
  private read = 0;
  /** `source` read so far by `takeFolded`. */
  private foldedRead = 0;
  private foldedSource: readonly TranscriptRow[] | null = null;

  constructor(private readonly measured: ReadonlyMap<string, number>) {}

  /** Brings the index up to `source`: the rows appended since the last call, or all of them when `source` is another
   *  array than the last. */
  sync(source: readonly TranscriptRow[]): void {
    if (source !== this.source || source.length < this.read) this.reset(source);
    for (let i = this.read; i < source.length; i++) {
      const row = source[i];
      if (isToolResultRow(row)) continue;
      const key = keyForRow(row);
      const index = this.rows.length;
      this.rows.push(row);
      this.seqToKey.set(row.seq, key);
      this.heights.append(this.measured.get(key) ?? estimateHeight(row));
      const held = this.at.get(key);
      if (held === undefined) this.at.set(key, index);
      else this.at.set(key, Array.isArray(held) ? [...held, index] : [held, index]);
    }
    this.read = source.length;
  }

  private reset(source: readonly TranscriptRow[]): void {
    this.rows.length = 0;
    this.seqToKey.clear();
    this.at.clear();
    this.heights.reset();
    this.source = source;
    this.read = 0;
  }

  /** A row's height was measured: `key`'s rows take it. A key with no row here changes nothing. */
  noteHeight(key: string, height: number): void {
    const held = this.at.get(key);
    if (held === undefined) return;
    for (const index of Array.isArray(held) ? held : [held]) this.heights.set(index, height);
  }

  /** The tool results of `source` not read before, in order (all of them when `source` is another array). The caller
   *  dedupes by seq, as a result already counted is not counted again. */
  takeFolded(source: readonly TranscriptRow[]): TranscriptRow[] {
    if (source !== this.foldedSource || source.length < this.foldedRead) { this.foldedSource = source; this.foldedRead = 0; }
    const out: TranscriptRow[] = [];
    for (let i = this.foldedRead; i < source.length; i++) if (isToolResultRow(source[i])) out.push(source[i]);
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
