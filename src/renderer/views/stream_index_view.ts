// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 724: what the stream lens and the side graph keep between frames, so a frame that appends
// a few envelopes costs the same at 190,000 envelopes as at 190. Before, each version change mapped
// every envelope to a row (`streamRows`), walked every row for the spans (`streamSpans`) and the
// times (`eventTimes`), rebuilt a seq map of every row, and drew a DOM row for each (561 ms of one
// frame at 37,606 envelopes, 3,360 ms at 193,605: runs/packaged/sprint-724/before_meta-down_*.log).
//
// `StreamIndex` reads the focused pane's envelope array, which grows in place
// (src/renderer/controller/run_controller.ts), only from where it stopped, and starts over when the
// controller replaces the array. It holds, as the whole-record functions in stream_lanes.ts built
// them on each call:
//   - the rows, and each row's time (`TimeFold`, src/renderer/views/event_time.ts);
//   - the spans of the three lifelines: the closed ones in start order with a prefix maximum of
//     their ends, so the first span that holds a seq is found by a binary search, and the few still
//     open, read at the record's last seq as `streamSpans` reads them;
//   - the side graph's lanes, rebuilt only when a call, a result or a turn end arrived;
//   - the seq to row map, the rows the `app` level shows, and find's match count for one query.
// P-0.88-STREAM-DELTAS-GROUPED: each level also keeps its rows with every group of consecutive
// deltas of one kind (`DELTA_KINDS`) folded into one entry, so the lens draws a group as one row
// until the user opens it; the meta state holds which groups are open, passed in as their first
// seqs.
// No DOM, no state beyond the record. src/renderer/views/__tests__/stream_index_view.spec.ts checks
// every answer against the whole-record functions.

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import { TimeFold, type EventTime } from "./event_time";
import { DeltaGroups, type ShownEntry } from "./stream_delta_groups";
import {
  connector,
  lensRow,
  LANES,
  laneOf,
  type Connector,
  type Lane,
  type LensInput,
  type LensRow,
  type SideLane,
  type Span,
} from "./stream_lanes";
import {
  findText,
  isReturnProducer,
  isTurnEnd,
  PLUMBING,
  str,
  streamRow,
  type RawEnvelope,
  type StreamRow,
} from "./stream_rows";

const MODEL_COLORS = { color: "#3d5166", bright: "#82a5c8" } as const;
const TOOL_COLORS = { color: "#4d6b6e", bright: "#7fb3b8" } as const;
const DELEGATE_COLORS = { color: "#665f7d", bright: "#a08fc9" } as const;

class IntervalLane {
  readonly spans: Span[] = [];
  private readonly reach: number[] = [];

  clear(): void {
    this.spans.length = 0;
    this.reach.length = 0;
  }

  insert(span: Span): void {
    let lo = 0;
    let hi = this.spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.spans[mid].start <= span.start) lo = mid + 1;
      else hi = mid;
    }
    this.spans.splice(lo, 0, span);
    this.reach.splice(lo, 0, 0);
    for (let i = lo; i < this.spans.length; i++)
      this.reach[i] = Math.max(i === 0 ? -Infinity : this.reach[i - 1], this.spans[i].end);
  }

  first(seq: number): Span | null {
    let lo = 0;
    let hi = this.spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.reach[mid] >= seq) hi = mid;
      else lo = mid + 1;
    }
    return lo < this.spans.length && this.spans[lo].start <= seq ? this.spans[lo] : null;
  }
}

interface Open {
  seq: number;
  kind: string;
}

export class StreamIndex {
  readonly rows: StreamRow[] = [];
  readonly times: ReadonlyMap<number, EventTime>;
  readonly closesPark = new Set<number>();
  private readonly timeFold = new TimeFold();
  private readonly rowOf = new Map<number, number>();
  private readonly appRows: number[] = [];
  private readonly groups = { all: new DeltaGroups(), app: new DeltaGroups() };
  private readonly views = {
    all: { read: -1, open: null as ReadonlySet<number> | null, list: [] as number[] },
    app: { read: -1, open: null as ReadonlySet<number> | null, list: [] as number[] },
  };
  private source: readonly RawEnvelope[] | null = null;
  private read = 0;

  private readonly lanes: Record<Lane, IntervalLane> = {
    model: new IntervalLane(),
    delegation: new IntervalLane(),
    external: new IntervalLane(),
  };
  private modelOpen: number | null = null;
  private readonly starts = new Map<string, Open>();
  private parkOpen: number | null = null;
  private readonly calls = new Map<string, { start: number; tool: string }>();
  private openCache: Record<Lane, Span[]> | null = null;

  private readonly results: { seq: number; id: string }[] = [];
  private readonly ends: number[] = [];
  private toolLanes: SideLane[] | null = null;
  private toolVersion = 0;
  private returnedLane: SideLane | null = null;

  private findQuery = "";
  private findCount = 0;
  private findRead = 0;

  constructor() {
    this.times = this.timeFold.times;
  }

  sync(source: readonly RawEnvelope[]): void {
    if (source !== this.source || source.length < this.read) this.reset(source);
    for (let i = this.read; i < source.length; i++) this.add(source[i]);
    if (this.read !== source.length) this.openCache = null;
    this.read = source.length;
  }

  private reset(source: readonly RawEnvelope[]): void {
    this.rows.length = 0;
    this.timeFold.reset();
    this.closesPark.clear();
    this.rowOf.clear();
    this.appRows.length = 0;
    this.groups.all.clear();
    this.groups.app.clear();
    this.views.all.read = -1;
    this.views.app.read = -1;
    for (const lane of Object.values(this.lanes)) lane.clear();
    this.modelOpen = null;
    this.starts.clear();
    this.parkOpen = null;
    this.calls.clear();
    this.openCache = null;
    this.results.length = 0;
    this.ends.length = 0;
    this.toolLanes = null;
    this.toolVersion += 1;
    this.returnedLane = null;
    this.findQuery = "";
    this.findCount = 0;
    this.findRead = 0;
    this.source = source;
    this.read = 0;
  }

  private add(env: RawEnvelope): void {
    const row = streamRow(env);
    const at = this.rows.length;
    this.rows.push(row);
    this.rowOf.set(row.seq, at);
    this.timeFold.add(env);
    this.groups.all.add(at, row.rawKind);
    if (!PLUMBING.has(row.rawKind)) {
      this.appRows.push(at);
      this.groups.app.add(at, row.rawKind);
    }
    this.addSpans(row);
    if (row.rawKind === EnvelopeKind.ToolCall || row.rawKind === EnvelopeKind.ToolResult) {
      this.toolLanes = null;
      this.toolVersion += 1;
    }
    if (isTurnEnd(row.rawKind)) {
      this.ends.push(row.seq);
      this.returnedLane = null;
      this.toolVersion += 1;
    }
  }

  private addSpans(row: StreamRow): void {
    this.addModel(row);
    if (this.addProducer(row)) return;
    this.addPark(row);
    this.addCall(row);
  }

  private addModel(row: StreamRow): void {
    if (this.modelOpen === null) this.modelOpen = row.seq;
    if (row.rawKind !== EnvelopeKind.SessionEnded) return;
    this.lanes.model.insert({ start: this.modelOpen, end: row.seq, ...MODEL_COLORS });
    this.modelOpen = null;
  }

  private addProducer(row: StreamRow): boolean {
    const pkind = str(row.payload.kind);
    const instance = row.producerInstance;
    if (
      row.rawKind === EnvelopeKind.ProducerStarted &&
      instance &&
      pkind &&
      !isReturnProducer(pkind)
    )
      this.starts.set(instance, { seq: row.seq, kind: pkind });
    if (row.rawKind !== EnvelopeKind.ProducerCompleted || !instance || !this.starts.has(instance))
      return false;
    const started = this.starts.get(instance) as Open;
    this.starts.delete(instance);
    if (started.kind !== "model")
      this.lanes.delegation.insert({
        start: started.seq,
        end: row.seq,
        ...TOOL_COLORS,
        kind: started.kind,
      });
    return true;
  }

  private addPark(row: StreamRow): void {
    if (
      row.rawKind === EnvelopeKind.TriggerFired &&
      isReturnProducer(row.payload.starts) &&
      this.parkOpen === null
    )
      this.parkOpen = row.seq;
    if (row.rawKind !== EnvelopeKind.UserMessage || this.parkOpen === null) return;
    this.lanes.external.insert({
      start: this.parkOpen,
      end: row.seq,
      ...MODEL_COLORS,
      kind: "park",
    });
    this.closesPark.add(row.seq);
    this.parkOpen = null;
  }

  private addCall(row: StreamRow): void {
    if (row.rawKind === EnvelopeKind.ToolCall)
      this.calls.set(str(row.payload.call_id), { start: row.seq, tool: str(row.payload.tool) });
    if (row.rawKind !== EnvelopeKind.ToolResult) return;
    const id = str(row.payload.call_id);
    this.results.push({ seq: row.seq, id });
    const call = this.calls.get(id);
    if (!call) return;
    this.lanes.delegation.insert({
      start: call.start,
      end: row.seq,
      ...(call.tool === "delegate" ? DELEGATE_COLORS : TOOL_COLORS),
      kind: call.tool || "tool",
    });
  }

  private open(): Record<Lane, Span[]> {
    if (this.openCache) return this.openCache;
    const lastSeq = this.rows.length ? this.rows[this.rows.length - 1].seq : 0;
    const model: Span[] =
      this.rows.length && this.modelOpen !== null
        ? [{ start: this.modelOpen, end: lastSeq, ...MODEL_COLORS }]
        : [];
    const delegation: Span[] = [];
    if (this.rows.length) {
      for (const st of this.starts.values())
        if (st.kind !== "model")
          delegation.push({ start: st.seq, end: lastSeq, ...TOOL_COLORS, kind: st.kind });
      delegation.sort((a, b) => a.start - b.start);
    }
    const external: Span[] =
      this.parkOpen !== null
        ? [{ start: this.parkOpen, end: this.parkOpen, ...MODEL_COLORS, kind: "park" }]
        : [];
    this.openCache = { model, delegation, external };
    return this.openCache;
  }

  private spanAt(lane: Lane, seq: number): Span | null {
    const closed = this.lanes[lane].first(seq);
    const open = this.open()[lane].find((s) => s.start <= seq && seq <= s.end) ?? null;
    if (!closed) return open;
    if (!open) return closed;
    return open.start < closed.start ? open : closed;
  }

  cellsFor(row: StreamRow): string[] {
    const own = laneOf(row);
    return LANES.map((ld) => {
      const sp = this.spanAt(ld.kind, row.seq);
      return sp ? (ld.kind === own ? sp.bright : sp.color) : "transparent";
    });
  }

  connectorFor(row: StreamRow): Connector | null {
    return connector(row, this.closesPark);
  }

  lensRow(row: StreamRow, input: LensInput): LensRow {
    return lensRow(row, this.times.get(row.seq), this.cellsFor(row), this.connectorFor(row), input);
  }

  shownCount(app: boolean): number {
    return app ? this.appRows.length : this.rows.length;
  }

  shownRow(app: boolean, position: number): StreamRow {
    return this.rows[app ? this.appRows[position] : position];
  }

  shownPosition(app: boolean, seq: number): number {
    const at = this.rowOf.get(seq);
    if (at === undefined) return -1;
    if (!app) return at;
    let lo = 0;
    let hi = this.appRows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.appRows[mid] < at) lo = mid + 1;
      else hi = mid;
    }
    return lo < this.appRows.length && this.appRows[lo] === at ? lo : -1;
  }

  private folded(app: boolean, open: ReadonlySet<number>): number[] {
    const groups = app ? this.groups.app : this.groups.all;
    if (open.size === 0) return groups.entries;
    const view = app ? this.views.app : this.views.all;
    if (view.read === this.rows.length && view.open === open) return view.list;
    const list: number[] = [];
    for (const entry of groups.entries) {
      list.push(entry);
      if (entry < 0 && open.has(this.rows[-entry - 1].seq))
        list.push(...(groups.members.get(-entry - 1) as number[]));
    }
    view.read = this.rows.length;
    view.open = open;
    view.list = list;
    return list;
  }

  shownCountIn(app: boolean, open: ReadonlySet<number>): number {
    return this.folded(app, open).length;
  }

  shownEntry(app: boolean, position: number, open: ReadonlySet<number>): ShownEntry {
    const groups = app ? this.groups.app : this.groups.all;
    const entry = this.folded(app, open)[position];
    if (entry >= 0) return { row: this.rows[entry], group: null };
    const row = this.rows[-entry - 1];
    const size = (groups.members.get(-entry - 1) as number[]).length;
    return { row, group: { size, open: open.has(row.seq) } };
  }

  positionIn(app: boolean, seq: number, open: ReadonlySet<number>): number {
    const at = this.rowOf.get(seq);
    if (at === undefined) return -1;
    const list = this.folded(app, open);
    if (open.size) return list.indexOf(at);
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const entry = list[mid];
      if ((entry >= 0 ? entry : -entry - 1) < at) lo = mid + 1;
      else hi = mid;
    }
    return lo < list.length && list[lo] === at ? lo : -1;
  }

  foldedHead(app: boolean, seq: number, open: ReadonlySet<number>): StreamRow | null {
    const at = this.rowOf.get(seq);
    if (at === undefined) return null;
    const head = (app ? this.groups.app : this.groups.all).headOf.get(at);
    if (head === undefined || open.has(this.rows[head].seq)) return null;
    return this.rows[head];
  }

  rowBySeq(seq: number): StreamRow | undefined {
    const at = this.rowOf.get(seq);
    return at === undefined ? undefined : this.rows[at];
  }

  matches(query: string): number {
    if (query !== this.findQuery) {
      this.findQuery = query;
      this.findCount = 0;
      this.findRead = 0;
    }
    for (let i = this.findRead; i < this.rows.length; i++)
      if (findText(this.rows[i]).includes(query)) this.findCount += 1;
    this.findRead = this.rows.length;
    return this.findCount;
  }

  sideLanes(): SideLane[] {
    const out: SideLane[] = [];
    const model = [...this.lanes.model.spans, ...this.open().model];
    if (model.length)
      out.push({
        label: "model",
        color: "#82a5c8",
        segs: model.map((sp) => ({
          from: sp.start,
          to: sp.end + 0.6,
          base: sp.bright,
          seq: sp.start,
        })),
      });
    out.push(...this.builtToolLanes());
    const returned = this.builtReturnedLane();
    if (returned) out.push(returned);
    return out;
  }

  private builtToolLanes(): SideLane[] {
    if (this.toolLanes) return this.toolLanes;
    const byName = new Map<string, { start: number; end: number }[]>();
    for (const result of this.results) {
      const call = this.calls.get(result.id);
      if (!call) continue;
      const name = call.tool || "tool";
      const list = byName.get(name);
      if (list) list.push({ start: call.start, end: result.seq });
      else byName.set(name, [{ start: call.start, end: result.seq }]);
    }
    const lanes: SideLane[] = [];
    for (const [name, list] of byName) {
      const delegate = name === "delegate";
      lanes.push({
        label: delegate ? "⑂ delegate" : name,
        color: delegate ? "#a08fc9" : "#7fb3b8",
        segs: list.map((sp) => ({
          from: sp.start,
          to: sp.end + 0.6,
          base: delegate ? "#665f7d" : "#4d6b6e",
          seq: sp.start,
        })),
      });
    }
    this.toolLanes = lanes;
    return lanes;
  }

  private builtReturnedLane(): SideLane | null {
    if (this.returnedLane) return this.returnedLane;
    if (!this.ends.length) return null;
    this.returnedLane = {
      label: "returned",
      color: "#82a5c8",
      segs: this.ends.map((seq) => ({
        from: Math.max(0, seq - 0.5),
        to: seq + 0.6,
        base: "#82a5c8",
        seq,
      })),
    };
    return this.returnedLane;
  }

  get laneVersion(): number {
    return this.toolVersion;
  }

  axis(): { first: number; last: number } {
    if (!this.rows.length) return { first: 0, last: 1 };
    const first = this.rows[0].seq;
    return { first, last: Math.max(this.rows[this.rows.length - 1].seq, first + 1) };
  }
}

const indexes = new WeakMap<readonly RawEnvelope[], StreamIndex>();

export function streamIndexFor(envelopes: readonly RawEnvelope[]): StreamIndex {
  let index = indexes.get(envelopes);
  if (!index) {
    index = new StreamIndex();
    indexes.set(envelopes, index);
  }
  index.sync(envelopes);
  return index;
}
