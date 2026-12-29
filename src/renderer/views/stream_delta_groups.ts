// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// P-0.88-STREAM-DELTAS-GROUPED: one level of meta's stream with every group of consecutive
// deltas of one kind (`DELTA_KINDS`) folded into one entry. An entry is a row's index, or the
// negated index (minus one) of a group's first row; `members` lists a group's rows and `headOf`
// maps each member to its group's first row. src/renderer/views/stream_index_view.ts keeps one per
// level and reads it.

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import { type StreamRow } from "./stream_rows";

export const DELTA_KINDS: ReadonlySet<string> = new Set([
  EnvelopeKind.ModelThinking,
  EnvelopeKind.ModelReplyFragment,
  EnvelopeKind.ToolProgress,
  EnvelopeKind.PromptFragment,
]);

export interface ShownEntry {
  row: StreamRow;
  group: { size: number; open: boolean } | null;
}

export class DeltaGroups {
  readonly entries: number[] = [];
  readonly members = new Map<number, number[]>();
  readonly headOf = new Map<number, number>();
  private lastAt = -1;
  private lastKind = "";
  private lastHead: number | null = null;

  clear(): void {
    this.entries.length = 0;
    this.members.clear();
    this.headOf.clear();
    this.lastAt = -1;
    this.lastKind = "";
    this.lastHead = null;
  }

  add(at: number, kind: string): void {
    if (DELTA_KINDS.has(kind) && kind === this.lastKind) {
      if (this.lastHead === null) {
        this.lastHead = this.lastAt;
        this.members.set(this.lastAt, [this.lastAt]);
        this.headOf.set(this.lastAt, this.lastAt);
        this.entries[this.entries.length - 1] = -(this.lastAt + 1);
      }
      (this.members.get(this.lastHead) as number[]).push(at);
      this.headOf.set(at, this.lastHead);
    } else {
      this.entries.push(at);
      this.lastHead = null;
    }
    this.lastAt = at;
    this.lastKind = kind;
  }
}
