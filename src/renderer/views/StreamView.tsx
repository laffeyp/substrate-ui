// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Meta's stream lens (sprint 291; plan PLAN-2026-11-04-shell-to-react-r5.md, D2, F328): the
// lifelines' legend, one row per envelope with its seq, time, kind and gist, and under the lit row
// the inspector. Styles are the stream block's in the dc-runtime template (`web/reveal.html` at
// `d4322e1`). The rows come from src/renderer/views/stream_rows.ts;
// the record from src/renderer/app/state/stream.ts, the view's state from
// src/renderer/views/meta_state.ts and find's query from src/renderer/surface/find.ts.
//
// Sprint 724: the lens draws only the rows in view. The rows and the lanes come from `StreamIndex`
// (src/renderer/views/stream_index_view.ts), which reads the envelopes a frame appended and no
// others, and every row has one height, so the first row at a scroll offset is a division. A pane's
// record of 190,000 envelopes drew 190,000 rows, 3.4 s a frame (runs/packaged/sprint-724/before_*).
// The selected row and its inspector are always drawn, wherever the view is scrolled (the editor's
// ACTIVITY jumps to them).
//
// P-0.88-STREAM-DELTAS-GROUPED: consecutive deltas of one kind (thinking, reply fragments, tool
// progress, prompt fragments) are one row, `kind ▸ ×n`, until a click opens the group; a seq
// selected elsewhere inside a folded group opens it.
//
// F328: the inspector showed the payload with the producer's kind and instance merged in, which the
// lanes read; it now shows the record's payload as it arrived, and the producer on its own line.

import * as React from "react";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { inspectorView, LANES, type LensRow } from "./stream_lanes";
import { type StreamRow } from "./stream_rows";
import { streamIndexFor, type StreamIndex } from "./stream_index_view";
import { type EventTime } from "./event_time";
import { find } from "../surface/find";
import { stream } from "../app/state/stream";
import { groupKey, meta, openGroup, pickSeq, toggleGroup } from "./meta_state";
import { stopFollowingStream } from "./scroll_follow";
import { STICK_PX } from "./scroll_follow";
import { SeqSelectedHow } from "../vocabulary/signals.gen";
import { GraphDirection, RevealLevel } from "./meta_state";
import "../surface/hover.css";

const LANE_W = LANES.length * 12 - 4;
const LEGEND_TITLE =
  "one lane per producer kind, derived from the record — spans run ToolCall→ToolResult; ⑂ child spans violet on the tool lane; sub-tracks appear only under real concurrency";
const label: React.CSSProperties = {
  color: "#62676f",
  fontSize: 10,
  letterSpacing: ".1em",
  paddingTop: 2,
};
const value: React.CSSProperties = { color: "#9aa0a8" };

const ROW_HEIGHT_ESTIMATE = 12 * 2.05 + 2;
const INSPECTOR_ESTIMATE = 230;
const OVERSCAN = 14;

function Cells({ row, conn }: { row: LensRow; conn: boolean }): React.ReactElement {
  const c = conn ? row.conn : null;
  return (
    <span
      style={{
        width: LANE_W,
        display: "flex",
        gap: 4,
        flex: "none",
        position: conn ? "relative" : undefined,
      }}
    >
      {row.cells.map((bg, at) => (
        <span key={at} style={{ width: 8, borderRadius: 2, background: bg }} />
      ))}
      {c && (
        <>
          <span
            style={{
              position: "absolute",
              left: c.l,
              top: "50%",
              width: Math.max(c.w, 2),
              height: 2,
              background: c.c,
              opacity: 0.75,
              transform: "translateY(-1px)",
            }}
          />
          <span
            style={{
              position: "absolute",
              left: c.dot,
              top: "50%",
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: c.c,
              transform: "translate(-2px,-2.5px)",
            }}
          />
        </>
      )}
    </span>
  );
}

function Inspector({
  row,
  lens,
  down,
  times,
  measure,
}: {
  row: StreamRow;
  lens: LensRow;
  down: boolean;
  times: ReadonlyMap<number, EventTime>;
  measure: React.Ref<HTMLDivElement>;
}): React.ReactElement {
  const view = inspectorView(row, times);
  return (
    <div
      ref={measure}
      style={{ display: "flex", gap: 10, padding: "2px 16px 8px", alignItems: "stretch" }}
    >
      {down && <Cells row={lens} conn={false} />}
      <div
        data-stream-inspector={String(view.seq)}
        style={{
          flex: 1,
          padding: "11px 14px",
          background: "#212327",
          borderLeft: `2px solid ${view.color}`,
          borderRadius: "0 6px 6px 0",
          lineHeight: 1.8,
          fontSize: 12,
        }}
      >
        <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
          <span style={{ fontSize: 10, letterSpacing: ".14em", color: "#62676f" }}>INSPECT</span>
          <span
            style={{
              color: view.color,
              border: "1px solid rgba(255,255,255,.12)",
              borderRadius: 5,
              padding: "0 8px",
              fontSize: 11,
            }}
          >
            {view.kind}
          </span>
          <span style={{ color: "#62676f", fontSize: 11 }}>
            seq {view.seq} · click the row again to close
          </span>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "78px 1fr",
            gap: "2px 12px",
            marginTop: 8,
            fontSize: 12,
          }}
        >
          <span style={label}>SCHEMA</span>
          <span style={value}>{view.schema}</span>
          <span style={label}>TIME</span>
          <span style={value}>{view.time}</span>
          <span style={label}>PRODUCER</span>
          <span style={value}>{view.producer}</span>
        </div>
        <div style={{ marginTop: 8 }}>
          <div style={{ color: "#62676f", fontSize: 10, letterSpacing: ".1em" }}>PAYLOAD</div>
          <pre
            style={{
              margin: "4px 0 0",
              padding: "9px 12px",
              background: "#1a1c20",
              borderRadius: 6,
              fontFamily: "inherit",
              fontSize: 11,
              color: "#9aa0a8",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {view.payload}
          </pre>
        </div>
      </div>
    </div>
  );
}

interface RowWindow {
  ranges: [number, number][];
}

function rowAt(y: number, count: number, height: number, selected: number, extra: number): number {
  let at: number;
  if (selected < 0 || y < (selected + 1) * height) at = Math.floor(y / height);
  else if (y < (selected + 1) * height + extra) at = selected;
  else at = Math.floor((y - extra) / height);
  return Math.max(0, Math.min(count - 1, at));
}

function windowOf(
  count: number,
  height: number,
  selected: number,
  extra: number,
  scrollTop: number,
  viewHeight: number,
  atBottom: boolean,
): RowWindow {
  if (count === 0) return { ranges: [] };
  const total = count * height + (selected >= 0 ? extra : 0);
  const top = atBottom ? Math.max(0, total - viewHeight) : Math.max(0, scrollTop);
  const first = rowAt(top, count, height, selected, extra);
  const last = rowAt(top + viewHeight, count, height, selected, extra);
  const ranges: [number, number][] = [
    [Math.max(0, first - OVERSCAN), Math.min(count - 1, last + OVERSCAN)],
  ];
  if (selected >= 0 && (selected < ranges[0][0] || selected > ranges[0][1])) {
    ranges.push([selected, selected]);
    ranges.sort((a, b) => a[0] - b[0]);
    if (ranges[0][1] + 1 >= ranges[1][0])
      ranges.splice(0, 2, [ranges[0][0], Math.max(ranges[0][1], ranges[1][1])]);
  }
  return { ranges };
}

interface Layout {
  scrollTop: number;
  viewHeight: number;
  atBottom: boolean;
}

function layoutOf(list: HTMLElement | null, scroller: HTMLElement | null): Layout {
  if (!list || !scroller || scroller.clientHeight === 0)
    return {
      scrollTop: 0,
      viewHeight: typeof window === "undefined" ? 0 : window.innerHeight,
      atBottom: true,
    };
  const listTop =
    list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  return {
    scrollTop: scroller.scrollTop - listTop,
    viewHeight: scroller.clientHeight,
    atBottom: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= STICK_PX,
  };
}

function Row({
  r,
  down,
  onPick,
  group,
}: {
  r: LensRow;
  down: boolean;
  onPick: (ev: React.MouseEvent<HTMLDivElement>) => void;
  group?: { size: number; open: boolean };
}): React.ReactElement {
  return (
    <div
      data-stream-row={group ? undefined : String(r.seq)}
      data-stream-group={group ? String(r.seq) : undefined}
      data-open={group ? (group.open ? "1" : "0") : undefined}
      className="hover-stream-row"
      onClick={onPick}
      title={group ? "click to open or fold the group" : "click to inspect · click again to close"}
      style={{
        padding: "1px 16px",
        display: "flex",
        gap: 10,
        alignItems: "stretch",
        cursor: "pointer",
        background: r.bg,
        opacity: r.opacity,
      }}
    >
      {down && <Cells row={r} conn={true} />}
      <span style={{ color: "#4a4e55", width: 34, flex: "none", textAlign: "right" }}>{r.seq}</span>
      <span style={{ color: "#4a4e55", width: 50, flex: "none", fontSize: 11 }}>{r.t}</span>
      <span style={{ color: r.kindColor, width: 132, flex: "none" }}>{r.kind}</span>
      <span
        style={{
          color: "#62676f",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {group ? `${group.open ? "▾" : "▸"} ×${group.size}` : r.line}
      </span>
    </div>
  );
}

interface Parts {
  index: StreamIndex;
  open: ReadonlySet<number>;
  app: boolean;
  down: boolean;
  sel: number | null;
  query: string;
  paneId: number;
  rowHeight: number;
  measure: React.Ref<HTMLDivElement>;
}

function drawnRows(parts: Parts, win: RowWindow): React.ReactNode[] {
  const { index, open, app, down, sel, query, paneId, rowHeight, measure } = parts;
  const out: React.ReactNode[] = [];
  const count = index.shownCountIn(app, open);
  let at = 0;
  for (const [from, to] of win.ranges) {
    if (from > at)
      out.push(
        <div key={"gap" + at} data-stream-spacer="1" style={{ height: (from - at) * rowHeight }} />,
      );
    for (let i = from; i <= to; i++) {
      const { row, group } = index.shownEntry(app, i, open);
      const r = index.lensRow(row, { sel, app, query });
      if (group) {
        out.push(
          <Row
            key={"group" + r.seq}
            r={{ ...r, bg: "transparent", opacity: 1 }}
            down={down}
            group={group}
            onPick={() => toggleGroup(r.seq, row.rawKind, paneId)}
          />,
        );
        continue;
      }
      out.push(
        <React.Fragment key={r.seq}>
          <Row
            r={r}
            down={down}
            onPick={(ev) => {
              if (sel !== r.seq) stopFollowingStream(ev.currentTarget);
              pickSeq(r.seq, paneId, SeqSelectedHow.STREAM_ROW);
            }}
          />
          {r.sel && (
            <Inspector row={row} lens={r} down={down} times={index.times} measure={measure} />
          )}
        </React.Fragment>,
      );
    }
    at = to + 1;
  }
  if (count > at)
    out.push(
      <div key={"gap" + at} data-stream-spacer="1" style={{ height: (count - at) * rowHeight }} />,
    );
  return out;
}

export function StreamView({ paneId }: { paneId: number }): React.ReactElement {
  const st = useSyncExternalStore(stream.subscribe, stream.getSnapshot);
  const fd = useSyncExternalStore(find.subscribe, find.getSnapshot);
  const mt = useSyncExternalStore(meta.subscribe, meta.getSnapshot);
  const down = mt.dir === GraphDirection.Down;
  const app = mt.level === RevealLevel.App;
  const index = streamIndexFor(st.envelopes);
  const open = useMemo(() => {
    const heads = new Set<number>();
    const prefix = groupKey(paneId, 0).slice(0, -1);
    for (const key of mt.open)
      if (key.startsWith(prefix)) heads.add(Number(key.slice(prefix.length)));
    return heads;
  }, [mt.open, paneId]);
  const query = fd.open && fd.scope === "stream" ? fd.q.trim().toLowerCase() : "";
  const listRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLElement | null>(null);
  const insRef = useRef<HTMLDivElement | null>(null);
  const [rowHeight, setRowHeight] = useState(ROW_HEIGHT_ESTIMATE);
  const [inspectorHeight, setInspectorHeight] = useState(INSPECTOR_ESTIMATE);
  const [, setTick] = useState(0);

  useLayoutEffect(() => {
    const list = listRef.current;
    const scroller = list?.closest<HTMLElement>("[data-stream-scroll]") ?? null;
    scrollerRef.current = scroller;
    if (!scroller) return;
    let frame: number | null = null;
    const invalidate = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        setTick((t) => t + 1);
      });
    };
    scroller.addEventListener("scroll", invalidate, { passive: true });
    const observer = new ResizeObserver(invalidate);
    observer.observe(scroller);
    invalidate();
    return () => {
      scroller.removeEventListener("scroll", invalidate);
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);

  const count = index.shownCountIn(app, open);
  const selected = mt.sel === null ? -1 : index.positionIn(app, mt.sel, open);
  const folded = mt.sel === null ? null : index.foldedHead(app, mt.sel, open);

  useLayoutEffect(() => {
    if (folded) openGroup(folded.seq, folded.rawKind, paneId);
  }, [folded, paneId]);
  const layout = layoutOf(listRef.current, scrollerRef.current);
  const win = windowOf(
    count,
    rowHeight,
    selected,
    inspectorHeight,
    layout.scrollTop,
    layout.viewHeight,
    layout.atBottom,
  );
  const children = drawnRows(
    { index, open, app, down, sel: mt.sel, query, paneId, rowHeight, measure: insRef },
    win,
  );

  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>("[data-stream-row]");
    if (row) {
      const measured = row.getBoundingClientRect().height;
      if (measured > 0 && Math.abs(measured - rowHeight) > 0.01) setRowHeight(measured);
    }
    const ins = insRef.current;
    if (ins) {
      const measured = ins.getBoundingClientRect().height;
      if (measured > 0 && Math.abs(measured - inspectorHeight) > 0.5) setInspectorHeight(measured);
    }
  }, [rowHeight, inspectorHeight, count, mt.sel, down]);

  return (
    <>
      {down && (
        <div
          style={{
            display: "flex",
            gap: 8,
            padding: "2px 16px 4px",
            fontSize: 10,
            color: "#62676f",
            flexWrap: "wrap",
            alignItems: "baseline",
          }}
        >
          <span style={{ color: "#4a4e55" }} title={LEGEND_TITLE}>
            lanes ·
          </span>
          {LANES.map((ld) => (
            <span key={ld.kind} style={{ color: "#82a5c8" }}>
              {ld.label}
            </span>
          ))}
        </div>
      )}
      <div ref={listRef} style={{ fontSize: 12, lineHeight: 2.05, paddingBottom: 8 }}>
        {children}
      </div>
    </>
  );
}
