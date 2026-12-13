// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// - HISTORY: every edit, newest first, by the session (a ToolCall to edit_file or write_file whose
//   ToolResult is ok) or by hand (FileWritten), with + and − line counts and whether the record
//   holds the earlier text a step back would restore (BLACKBOARD 2026-11-09, HISTORY's earlier
//   texts).
// - each hunk's author: every line carries the edit that last wrote it, and every gap the edit that
//   last removed lines there, forward through each edit the record holds; a hunk's author is the
//   newest of its lines' (a removal: its gap's). Lines whose author the record cannot show are
//   "unattributed" (D6).
//
// Sprint 724: what the inspector draws for one file, kept between frames. `fileActivity` and
// `fileHistoryState` (views/file_activity_view.ts, below) walked the whole record and looked up
// each call's result from its first envelope, each frame the pane's record grew (20 ms of a
// 193,605-envelope frame, runs/packaged/sprint-724/before_editor-inspector_193605.log).
//
// The fold reads the envelopes appended since it last read, and starts over when the controller
// replaces the array. It holds
//   - each call's ACTIVITY row, which can change when the call's result comes (a read's lines, a
//     grep's matches), so a call that names the file or is a grep waits for its result and takes it
//     when it lands;
//   - the envelopes the history walk reads, those that name the file, so the walk runs over them
//     and not the record, again only when one of them arrived or got its result.
// `activity()` and `history()` are `fileActivity` and `fileHistoryState` over the whole array
// (web/views/__tests__/record_folds.spec.ts).

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../controller";
import { activityRow, type ActivityRow } from "./file_activity_view";
import { diffOps, lineDelta, lines, type Hunk } from "./line_diff";
import { recordIndexFor, resultKey, textOf, type RecordIndex } from "./record_index_view";
import { FILE_TOOLS, HISTORY_VIEW, readResult, relPath, resultOf, turnOf } from "./workspace_calls";

export interface HistoryRow {
  seq: number;
  turn: number | null;
  author: "session" | "hand";
  tool: string | null;
  plus: number;
  minus: number;
  /** The record holds the text this edit replaced. */
  stepBack: boolean;
  /** Sprint 429: the file's whole text before and after this edit, when the record holds it
   *  (HISTORY's step back writes `before`, its step forward the next row's `after`). */
  before: string | null;
  after: string | null;
}

/** Per line of the file now, the seq of the edit that last wrote it, and per gap (before each line,
 *  and after the last) the seq of the edit that last removed lines there; null where the record
 *  cannot say. */
export interface Authors {
  lines: (number | null)[];
  gaps: (number | null)[];
}

const newer = (x: number | null, y: number | null) =>
  x === null ? y : y === null ? x : Math.max(x, y);

/** Carry each line's author and each gap's across one edit `prev` → `next` written by `seq`. */
function carry(prev: string, next: string, at: Authors, seq: number): Authors {
  const out: Authors = { lines: [], gaps: [] };
  let i = 0,
    gap: number | null = at.gaps[0] ?? null;
  for (const op of diffOps(prev, next)) {
    if (op === "del") {
      gap = newer(newer(gap, seq), at.gaps[i + 1] ?? null);
      i++;
      continue;
    }
    out.gaps.push(gap);
    if (op === "keep") {
      out.lines.push(at.lines[i]);
      gap = at.gaps[i + 1] ?? null;
      i++;
    } else {
      out.lines.push(seq);
      gap = null;
    }
  }
  out.gaps.push(gap);
  return out;
}
const fresh = (text: string, seq: number | null): Authors => ({
  lines: new Array<number | null>(lines(text)).fill(seq),
  gaps: new Array<number | null>(lines(text) + 1).fill(null),
});

/** The file's edits, newest first, and who wrote each line of `current` (the file's text now). */
export function fileHistory(
  envs: readonly RecordEnvelope[],
  path: string,
  workspace: string | null,
  current: string | null,
): HistoryRow[] {
  return walk(envs, path, workspace, current).rows;
}
export function fileAuthors(
  envs: readonly RecordEnvelope[],
  path: string,
  workspace: string | null,
  current: string | null,
): Authors {
  return walk(envs, path, workspace, current).authors;
}
/** The rows, the authors, and the file's text when the record first shows it ("opened"), for
 *  HISTORY's steps (sprint 429). */
export function fileHistoryState(
  envs: readonly RecordEnvelope[],
  path: string,
  workspace: string | null,
  current: string | null,
): { rows: HistoryRow[]; authors: Authors; opened: string | null } {
  return walk(envs, path, workspace, current);
}

const flat = (t: string | null) => (t === null ? null : t.replace(/\r\n?/g, "\n"));
/** Which HISTORY row the file's text is now: the newest whose text after it is `current`, or
 *  "opened" when it is the opening text; null when the text is none of them (a change off the
 *  record). */
export function litRow(
  rows: readonly HistoryRow[],
  opened: string | null,
  current: string | null,
): number | "opened" | null {
  const now = flat(current);
  if (now === null) return null;
  const i = rows.findIndex((r) => flat(r.after) === now);
  if (i >= 0) return i;
  return flat(opened) === now ? "opened" : null;
}
/** The text a step writes: back from the lit row its `before`; forward the newer row's `after`. */
export function stepText(
  rows: readonly HistoryRow[],
  opened: string | null,
  lit: number | "opened" | null,
  back: boolean,
): string | null {
  if (lit === null) return null;
  if (back) return lit === "opened" ? null : rows[lit].stepBack ? rows[lit].before : null;
  if (lit === "opened") return rows.length ? rows[rows.length - 1].after : null;
  return lit > 0 ? rows[lit - 1].after : null;
}

function walk(
  envs: readonly RecordEnvelope[],
  path: string,
  workspace: string | null,
  current: string | null,
): { rows: HistoryRow[]; authors: Authors; opened: string | null } {
  return walkEvents(envs, path, workspace, current, turnOf(envs), (call) => resultOf(envs, call));
}

/** The walk over `events`, which are the record's envelopes or only those that name the file (a
 *  FileWritten of it, a call to read, edit or write it): every other envelope is passed over, so
 *  the two give the same answer. `turn` and `resultOf` answer for the whole record (sprint 724: the
 *  inspector keeps the events of its file and asks the record's index). */
export function walkEvents(
  events: readonly RecordEnvelope[],
  path: string,
  workspace: string | null,
  current: string | null,
  turn: (seq: number) => number | null,
  resultOf: (call: RecordEnvelope) => RecordEnvelope | undefined,
): { rows: HistoryRow[]; authors: Authors; opened: string | null } {
  const rows: HistoryRow[] = [];
  // The file's whole text as the walk goes forward, from a whole read, a write or a save; its
  // authors beside it. A change the record does not hold (the text differs from what the walk
  // expects) is carried with an unattributed seq, so its lines read "unattributed".
  let known: string | null = null,
    at: Authors | null = null,
    opened: string | null = null;
  const outside = new Set<number>();
  // Each text the walk has seen, with its authors: a HISTORY step that writes one again takes them
  // back.
  const seen = new Map<string, Authors>();
  const meet = (text: string, seq: number) => {
    if (known === null || at === null) {
      known = text;
      at = fresh(text, null);
      opened ??= text;
      seen.set(text, at);
      return;
    }
    if (known !== text) {
      at = carry(known, text, at, seq);
      outside.add(seq);
      known = text;
      seen.set(text, at);
    }
  };
  for (const e of events) {
    if (e.kind === EnvelopeKind.FileWritten) {
      if (relPath(e.payload.path, workspace) !== path) continue;
      const before = e.payload.old_text == null ? "" : String(e.payload.old_text);
      const after = String(e.payload.new_text ?? "");
      meet(before, e.seq - 0.5);
      if (e.payload.view === HISTORY_VIEW) {
        // A step: the text is an earlier or later one again; its authors come back with it.
        at = seen.get(after) ?? carry(before, after, at!, e.seq);
        known = after;
        if (!seen.has(after)) {
          outside.add(e.seq);
          seen.set(after, at);
        }
        continue;
      }
      const d = lineDelta(before, after);
      rows.push({
        seq: e.seq,
        turn: turn(e.seq),
        author: "hand",
        tool: null,
        plus: d.plus,
        minus: d.minus,
        stepBack: true,
        before,
        after,
      });
      at = carry(before, after, at!, e.seq);
      known = after;
      seen.set(after, at);
      continue;
    }
    if (e.kind !== EnvelopeKind.ToolCall) continue;
    const tool = String(e.payload.tool);
    const args = (e.payload.args as unknown[]) ?? [];
    if (!FILE_TOOLS.has(tool) || relPath(args[0], workspace) !== path) continue;
    const res = resultOf(e);
    if (!res || res.payload.ok === false) continue;
    if (tool === "read_file") {
      const r = readResult(String(res.payload.output ?? ""));
      if (r.text !== null) meet(r.text, e.seq);
      continue;
    }
    let after: string | null;
    if (tool === "write_file") after = String(args[1] ?? "");
    else {
      // edit_file: search → replace, exactly once unless replace_all (the kernel refuses anything
      // else).
      const search = String(args[1] ?? ""),
        replace = String(args[2] ?? "");
      const all = args[3] === true || args[3] === "true";
      after =
        known !== null && search && (known as string).includes(search)
          ? all
            ? (known as string).split(search).join(replace)
            : (known as string).replace(search, replace)
          : null;
      if (after === null) {
        rows.push({
          seq: e.seq,
          turn: turn(e.seq),
          author: "session",
          tool,
          plus: lines(replace),
          minus: lines(search),
          stepBack: false,
          before: null,
          after: null,
        });
        known = null;
        at = null;
        continue;
      }
    }
    const stepBack = known !== null;
    const d = known !== null ? lineDelta(known, after) : { plus: lines(after), minus: 0 };
    rows.push({
      seq: e.seq,
      turn: turn(e.seq),
      author: "session",
      tool,
      plus: d.plus,
      minus: d.minus,
      stepBack,
      before: known,
      after,
    });
    at = known !== null && at !== null ? carry(known, after, at, e.seq) : fresh(after, e.seq);
    opened ??= known;
    known = after;
    seen.set(after, at);
  }
  let authors: Authors;
  if (current === null) authors = { lines: [], gaps: [] };
  else if (known === null || at === null) authors = fresh(current, null);
  else {
    authors = known === current ? at : carry(known, current, at, Number.POSITIVE_INFINITY);
    outside.add(Number.POSITIVE_INFINITY);
  }
  const own = (seq: number | null) => (seq === null || outside.has(seq) ? null : seq);
  return {
    rows: rows.reverse(),
    authors: { lines: authors.lines.map(own), gaps: authors.gaps.map(own) },
    opened,
  };
}

/** Who wrote a hunk: the newest author among its new lines and the gaps inside it; a removal, its
 * gap's. */
export function hunkAuthor(
  hunk: Hunk,
  authors: Authors,
  history: readonly HistoryRow[],
): HistoryRow | null {
  let seq: number | null = null;
  if (hunk.new_count > 0) {
    for (let k = hunk.new_start - 1; k < hunk.new_start - 1 + hunk.new_count; k++)
      seq = newer(newer(seq, authors.lines[k] ?? null), authors.gaps[k] ?? null);
  } else seq = authors.gaps[hunk.new_start] ?? null; // git -U0: a removal after line new_start
  return seq === null ? null : (history.find((r) => r.seq === seq) ?? null);
}

export function authorLabel(r: HistoryRow | null): string {
  if (!r) return "unattributed";
  if (r.author === "hand") return "by hand";
  return `by the session${r.turn !== null ? ` · turn ${r.turn}` : ""} · seq ${r.seq}${r.tool ? ` ${r.tool}` : ""}`;
}

interface Walked {
  rows: HistoryRow[];
  authors: Authors;
  opened: string | null;
}
interface Waiting {
  env: RecordEnvelope;
  at: number;
}

export class FileHistoryView {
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
