// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 723: what the windowed transcript (TranscriptView.tsx, sprint 529) keeps between renders,
// so a frame that appends a few rows costs the same at 190,000 rows as at 190. Before, each render
// filtered the whole transcript, rebuilt a seq-to-key map of every row and summed row heights from
// the top three times (`computeVisibleRange`): 186 ms of a 174 ms frame's profile at 193,605
// envelopes (runs/packaged/stage-7-fold-cost/profile_before_193605.log).
//
// `RowIndex` reads the controller's transcript array, which grows in place
// (src/renderer/controller/run_controller.ts), only from where it stopped, and starts over when the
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

import { TranscriptRole } from "../../controller";
import type { TranscriptRow } from "../../controller";
import { isToolResultRow } from "../../controller";

export interface VisibleRange {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

const BULK_MIN = 64;

export class HeightTree {
  private values: number[] = [];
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

  appendAll(heights: readonly number[]): void {
    if (heights.length <= BULK_MIN || heights.length * 2 < this.values.length) {
      for (const height of heights) this.append(height);
      return;
    }
    for (const height of heights) this.values.push(height);
    const n = this.values.length;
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

  prefix(count: number): number {
    let sum = 0;
    for (let i = count; i > 0; i -= i & -i) sum += this.tree[i];
    return sum;
  }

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
  return row.role === TranscriptRole.Tool ? EST_TOOL_HEIGHT : EST_TEXT_HEIGHT;
}

const OVERSCAN = 8;

export class RowIndex {
  readonly rows: TranscriptRow[] = [];
  private readonly heights = new HeightTree();
  private source: readonly TranscriptRow[] | null = null;
  private read = 0;
  private foldedRead = 0;
  private foldedSource: readonly TranscriptRow[] | null = null;

  constructor(private readonly measured: ReadonlyMap<string, number>) {}

  sync(source: readonly TranscriptRow[]): void {
    if (source !== this.source || source.length < this.read) this.reset(source);
    if (this.read === source.length) return;
    const heights: number[] = [];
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

  setHeight(index: number, height: number): void {
    if (index >= 0 && index < this.rows.length) this.heights.set(index, height);
  }

  totalHeight(): number {
    return this.heights.prefix(this.rows.length);
  }

  heightAbove(index: number): number {
    return this.heights.prefix(index);
  }

  drawnAt(row: TranscriptRow): number {
    if (!isToolResultRow(row)) return this.rows.indexOf(row);
    const key = keyForRow(row);
    return this.rows.findIndex((drawn) => keyForRow(drawn) === key);
  }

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
