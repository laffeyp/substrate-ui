// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 724: what the inspector draws for one file, kept between frames. `fileActivity` and
// `fileHistoryState` (derive/inspector.ts) walked the whole record and looked up each call's result
// from its first envelope, each frame the pane's record grew (20 ms of a 193,605-envelope frame,
// runs/packaged/sprint-724/before_editor-inspector_193605.log).
//
// The fold reads the envelopes appended since it last read, and starts over when the controller
// replaces the array. It holds
//   - each call's ACTIVITY row, which can change when the call's result comes (a read's lines, a
//     grep's matches), so a call that names the file or is a grep waits for its result and takes it
//     when it lands;
//   - the envelopes the history walk reads, those that name the file, so the walk runs over them
//     and not the record, again only when one of them arrived or got its result.
// `activity()` and `history()` are `fileActivity` and `fileHistoryState` over the whole array
// (web/app/__tests__/record_folds.spec.ts).

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../../controller/record_view/record_types";
import {
  activityRow,
  FILE_TOOLS,
  relPath,
  walkEvents,
  type ActivityRow,
  type Authors,
  type HistoryRow,
} from "./inspector";
import { recordIndexFor, resultKey, textOf, type RecordIndex } from "./record_index";

interface Walked {
  rows: HistoryRow[];
  authors: Authors;
  opened: string | null;
}
interface Waiting {
  env: RecordEnvelope;
  at: number;
}

export class InspectorFold {
  private source: readonly RecordEnvelope[] | null = null;
  private read = 0;
  private index: RecordIndex | null = null;
  private readonly slots: { at: number; row: ActivityRow }[] = [];
  private readonly waiting = new Map<string, Waiting[]>();
  private readonly events: RecordEnvelope[] = [];
  private version = 0;
  private listed: { version: number; rows: ActivityRow[] } | null = null;
  private walked: { version: number; current: string | null; value: Walked } | null = null;

  constructor(
    readonly path: string,
    readonly workspace: string | null,
  ) {}

  /** Reads the envelopes appended since the last call. */
  sync(envs: readonly RecordEnvelope[]): void {
    const index = recordIndexFor(envs);
    this.index = index;
    if (envs !== this.source || envs.length < this.read) this.reset(envs);
    for (let i = this.read; i < envs.length; i++) this.add(envs[i], i, index);
    this.read = envs.length;
  }

  private reset(envs: readonly RecordEnvelope[]): void {
    this.slots.length = 0;
    this.waiting.clear();
    this.events.length = 0;
    this.version += 1;
    this.listed = null;
    this.source = envs;
    this.read = 0;
  }

  /** The file's ACTIVITY rows, newest first. The same list until a call's row changes. */
  activity(): ActivityRow[] {
    if (this.listed === null)
      this.listed = { version: this.version, rows: this.slots.map((s) => s.row).reverse() };
    return this.listed.rows;
  }

  /** The file's HISTORY rows and authors for its text `current`. The same object while nothing
   * changed. */
  history(current: string | null): Walked {
    const index = this.index as RecordIndex;
    if (this.walked?.version !== this.version || this.walked.current !== current) {
      const value = walkEvents(
        this.events,
        this.path,
        this.workspace,
        current,
        (seq) => index.turnAt(seq),
        (call) => index.resultAfter(EnvelopeKind.ToolResult, call.payload.call_id, call.seq),
      );
      this.walked = { version: this.version, current, value };
    }
    return this.walked.value;
  }

  /** Puts a call's row where its place in the record puts it, or takes it out when the call has
   * none. */
  private place(at: number, row: ActivityRow | null): void {
    let lo = 0;
    let hi = this.slots.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.slots[mid].at < at) lo = mid + 1;
      else hi = mid;
    }
    const held = lo < this.slots.length && this.slots[lo].at === at;
    if (row === null) {
      if (held) this.slots.splice(lo, 1);
    } else if (held) this.slots[lo].row = row;
    else this.slots.splice(lo, 0, { at, row });
    this.listed = null;
  }

  private add(e: RecordEnvelope, i: number, index: RecordIndex): void {
    if (e.kind === EnvelopeKind.FileWritten) this.addWritten(e);
    else if (e.kind === EnvelopeKind.ToolCall) this.addCall(e, i, index);
    else if (e.kind === EnvelopeKind.ToolResult) this.land(e, index);
  }

  private addWritten(e: RecordEnvelope): void {
    if (relPath(e.payload.path, this.workspace) !== this.path) return;
    this.events.push(e);
    this.version += 1;
  }

  private addCall(e: RecordEnvelope, i: number, index: RecordIndex): void {
    const tool = textOf(e.payload.tool);
    const args = (e.payload.args as unknown[]) ?? [];
    const names = FILE_TOOLS.has(tool) && relPath(args[0], this.workspace) === this.path;
    if (names) {
      this.events.push(e);
      this.version += 1;
    }
    const res = index.resultAfter(EnvelopeKind.ToolResult, e.payload.call_id, e.seq);
    const row = activityRow(e, this.path, this.workspace, res, index.turnAt(e.seq));
    if (row) this.place(i, row);
    if ((names || tool === "grep") && !res) this.wait(e, i);
  }

  private wait(e: RecordEnvelope, at: number): void {
    const key = resultKey(EnvelopeKind.ToolResult, e.payload.call_id);
    if (key === null) return;
    const list = this.waiting.get(key);
    if (list) list.push({ env: e, at });
    else this.waiting.set(key, [{ env: e, at }]);
  }

  /** A result lands: the calls waiting for it take their rows from it, and the history walk reads
   * them again. */
  private land(e: RecordEnvelope, index: RecordIndex): void {
    const key = resultKey(EnvelopeKind.ToolResult, e.payload.call_id);
    const calls = key === null ? undefined : this.waiting.get(key);
    if (!calls || key === null) return;
    this.waiting.delete(key);
    for (const call of calls)
      this.place(
        call.at,
        activityRow(call.env, this.path, this.workspace, e, index.turnAt(call.env.seq)),
      );
    this.version += 1;
  }
}
