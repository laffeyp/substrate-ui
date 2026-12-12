// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 724: two questions the editor's views ask of the pane's record again and again, answered
// from an index the record's own growth extends. Before, each asked by scanning the whole array:
// `turnOf` filtered every envelope for the user messages, and `resultOf` and `resultFor` searched
// from the first envelope for a call's result, once per call (11 ms of a 193,605-envelope frame in
// the inspector, runs/packaged/sprint-724/before_editor-inspector_193605.log).
//
// `RecordIndex` reads the pane's envelope array, which grows in place
// (web/controller/run_controller.ts), only from where it stopped, and starts over when the
// controller replaces the array. It holds
//   - the turn each user message opened, by seq: `turnAt(seq)` is `turnOf(envs)(seq)`;
//   - the results of calls, by result kind and call id, in order: `resultAfter(kind, id, seq)` is
//     the first result of that kind after `seq` that carries the id, which is what `resultOf` and
//     `resultFor` find.
// Seqs rise along the array, as the controller appends them in the record's order; both answers
// rest on that.

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../../controller/record_view/record_types";

/** A call id as a key that is equal exactly when `===` says the ids are: a string, a number, a
 *  boolean, null or no id at all (`undefined === undefined`), and no key for an object (two objects
 *  are never `===`). */
export function idKey(id: unknown): string | null {
  switch (typeof id) {
    case "string":
      return "s" + id;
    case "number":
      return "n" + String(id);
    case "boolean":
      return "b" + String(id);
    case "undefined":
      return "u";
    case "object":
      return id === null ? "l" : null;
    default:
      return null;
  }
}

const RESULT_KINDS: ReadonlySet<string> = new Set([
  EnvelopeKind.ToolResult,
  EnvelopeKind.HarnessToolResult,
]);

/** `String(v ?? "")`: a payload field as the views read it as text. */
export function textOf(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "string") return v;
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- a payload field is read as the views always read it, as String(field): a number or boolean as its text, an object as "[object Object]"
  return String(v);
}

export const resultKey = (kind: string, id: unknown): string | null => {
  const key = idKey(id);
  return key === null ? null : kind + "\u0000" + key;
};

export class RecordIndex {
  private readonly marks: { seq: number; turn: number }[] = [];
  private readonly results = new Map<string, RecordEnvelope[]>();
  private source: readonly RecordEnvelope[] | null = null;
  private read = 0;

  /** Brings the index up to `source`: the envelopes appended since the last call, or all of them
   * when `source` is another array. */
  sync(source: readonly RecordEnvelope[]): void {
    if (source !== this.source || source.length < this.read) {
      this.marks.length = 0;
      this.results.clear();
      this.source = source;
      this.read = 0;
    }
    for (let i = this.read; i < source.length; i++) this.add(source[i]);
    this.read = source.length;
  }

  private add(e: RecordEnvelope): void {
    if (e.kind === EnvelopeKind.UserMessage)
      this.marks.push({ seq: e.seq, turn: Number(e.payload.turn_index) });
    else if (RESULT_KINDS.has(e.kind)) {
      const key = resultKey(e.kind, e.payload.call_id);
      if (key === null) return;
      const list = this.results.get(key);
      if (list) list.push(e);
      else this.results.set(key, [e]);
    }
  }

  /** The turn index of the last user message at or before `seq`, or null before the first. */
  turnAt(seq: number): number | null {
    let lo = 0;
    let hi = this.marks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.marks[mid].seq <= seq) lo = mid + 1;
      else hi = mid;
    }
    return lo === 0 ? null : this.marks[lo - 1].turn;
  }

  /** The first result of `kind` after `seq` that carries `callId`, or undefined. */
  resultAfter(kind: string, callId: unknown, seq: number): RecordEnvelope | undefined {
    const key = resultKey(kind, callId);
    const list = key === null ? undefined : this.results.get(key);
    if (!list) return undefined;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].seq > seq) hi = mid;
      else lo = mid + 1;
    }
    return lo < list.length ? list[lo] : undefined;
  }
}

/** The index of an envelope array, shared by every fold over it. */
const indexes = new WeakMap<readonly RecordEnvelope[], RecordIndex>();

export function recordIndexFor(envs: readonly RecordEnvelope[]): RecordIndex {
  let index = indexes.get(envs);
  if (!index) {
    index = new RecordIndex();
    indexes.set(envs, index);
  }
  index.sync(envs);
  return index;
}

/** The envelope with this seq, or undefined: a binary search, since seqs rise along the array. */
export function envelopeBySeq(
  envs: readonly RecordEnvelope[],
  seq: number,
): RecordEnvelope | undefined {
  let lo = 0;
  let hi = envs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (envs[mid].seq < seq) lo = mid + 1;
    else hi = mid;
  }
  return lo < envs.length && envs[lo].seq === seq ? envs[lo] : undefined;
}
