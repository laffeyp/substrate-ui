// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 072 — TranscriptView subscribes to a pane's RunController
// and renders each transcript row as a <Row>, keyed by callId+seq.
// ToolResult envelopes fold into their matching ToolCall, as the dc-runtime page folded them.
//
// Scroll is owned by useScrollAnchor (UI sprint 102): follow the bottom while the user is
// there, hold the row being read once they scroll up, per pane per view.
//
// Sprint 529: the transcript is windowed — only rows near the viewport have DOM nodes;
// distant rows are replaced by spacer divs whose heights come from a measurement cache.
//
// Sprint 745: with find open on the transcript, the focused pane marks every matching line (a tool
// result's is its call's card), the current one more strongly, and centres it on each step of find
// and each new query.

import * as React from "react";
import { usePaneView } from "../../surface/use_pane_view";
import { Row, type FindMark } from "./TranscriptRow";
import { useScrollAnchor } from "./use_scroll_anchor";
import { RowIndex, keyForRow, type VisibleRange } from "./transcript_row_index";
import { liveTailOf, meteredRows, useTailReveal } from "./text_reveal";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import { isToolResultRow } from "../../controller";
import type { PaneView, TranscriptRow } from "../../controller";
import { Signal, TranscriptRowSkippedReason } from "../../vocabulary/signals.gen";
import { STICK_PX } from "../scroll_follow";
import { currentIndex, find, findQuery, matchingLines } from "../../surface/find";
import { chrome } from "../../app/state/chrome";

interface TranscriptViewProps {
  paneId: number;
  view: "terminal" | "reveal";
}

export function startLine(snapshot: PaneView): string | null {
  if (!snapshot.driver) return null;
  const path = snapshot.workspacePath;
  const ownSandbox =
    !!path && !!snapshot.sessionId && path.endsWith(`/sessions/${snapshot.sessionId}/workspace`);
  const where =
    path && !ownSandbox ? path.replace(/^\/Users\/[^/]+/, "~") : "a per-session sandbox";
  const line = `session started with ${snapshot.driver} at ${where}`;
  return snapshot.toolsWithheld ? `${line}; no tools: ${snapshot.toolsWithheld}` : line;
}

function measureRowHeight(el: HTMLElement): number {
  const mt = parseFloat(el.style.marginTop || "0") || 0;
  return el.getBoundingClientRect().height + mt;
}

const heightCacheByKey = new Map<string, Map<string, number>>();
function getHeightCache(key: string): Map<string, number> {
  let m = heightCacheByKey.get(key);
  if (!m) {
    m = new Map();
    heightCacheByKey.set(key, m);
  }
  return m;
}
const viewportByKey = new Map<string, { scrollTop: number; clientHeight: number }>();

const followFind = (listener: () => void) => find.subscribe(listener);
const findState = () => find.getSnapshot();
const followChrome = (listener: () => void) => chrome.subscribe(listener);
const chromeState = () => chrome.getSnapshot();

function useFindMarks(
  paneId: number,
  snapshot: PaneView,
  rowIndex: RowIndex,
  centre: (seq: number, above: number) => void,
): (row: TranscriptRow) => FindMark | undefined {
  const { scope, current, steps } = React.useSyncExternalStore(followFind, findState);
  const { focusedPane } = React.useSyncExternalStore(followChrome, chromeState);
  const query = scope === "transcript" && focusedPane === paneId ? findQuery() : "";
  const { lines, rows, resultKeys } = React.useMemo(() => {
    const found = matchingLines(snapshot.transcript, query);
    return {
      lines: found,
      rows: new Set(found),
      resultKeys: new Set(found.filter(isToolResultRow).map(keyForRow)),
    };
  }, [snapshot, query]);
  const line = lines[currentIndex(current, lines.length)];
  const at = line ? rowIndex.drawnAt(line) : -1;
  const row = rowIndex.rows[at];
  const seenStep = React.useRef(steps);
  React.useLayoutEffect(() => {
    if (seenStep.current === steps) return;
    seenStep.current = steps;
    if (row) centre(row.seq, rowIndex.heightAbove(at));
  }, [steps, row, at, rowIndex, centre]);
  return (drawn) => {
    if (drawn === row) return "current";
    return rows.has(drawn) || resultKeys.has(keyForRow(drawn)) ? "match" : undefined;
  };
}

function pinToLastRow(range: VisibleRange, rowCount: number): void {
  if (range.endIndex >= rowCount - 1) return;
  range.endIndex = rowCount - 1;
  range.bottomSpacerHeight = 0;
}

function firstMountRange(index: RowIndex, viewportHeight: number): VisibleRange {
  const range = index.visibleRange(
    Math.max(0, index.totalHeight() - viewportHeight),
    viewportHeight,
  );
  pinToLastRow(range, index.rows.length);
  return range;
}

const rowIndexes = new WeakMap<readonly TranscriptRow[], Map<string, RowIndex>>();
function rowIndexFor(
  source: readonly TranscriptRow[],
  key: string,
  measured: ReadonlyMap<string, number>,
): RowIndex {
  let byKey = rowIndexes.get(source);
  if (!byKey) {
    byKey = new Map();
    rowIndexes.set(source, byKey);
  }
  let index = byKey.get(key);
  if (!index) {
    index = new RowIndex(measured);
    byKey.set(key, index);
  }
  return index;
}

interface DrawnKeys {
  keyOfSeq: Map<number, string>;
  positions: Map<string, number[]>;
}
function drawnKeys(rows: readonly TranscriptRow[], first: number): DrawnKeys {
  const out: DrawnKeys = { keyOfSeq: new Map(), positions: new Map() };
  rows.forEach((row, at) => {
    const key = keyForRow(row);
    out.keyOfSeq.set(row.seq, key);
    const held = out.positions.get(key);
    if (held) held.push(first + at);
    else out.positions.set(key, [first + at]);
  });
  return out;
}

export function TranscriptView(props: TranscriptViewProps): React.ReactElement | null {
  const snapshot = usePaneView(props.paneId);
  const { registerRow, attachTo, scrollerRef, centre } = useScrollAnchor(
    `${props.view}:${props.paneId}`,
    props.paneId,
  );
  const resultByCallId = snapshot.resultByCallId;
  const cacheKey = `${props.view}:${props.paneId}`;
  const heightCache = React.useRef<Map<string, number>>(getHeightCache(cacheKey));
  const rowIndex = rowIndexFor(snapshot.transcript, cacheKey, heightCache.current);
  rowIndex.sync(snapshot.transcript);
  const rows: TranscriptRow[] = rowIndex.rows;
  const findMarkOf = useFindMarks(props.paneId, snapshot, rowIndex, centre);
  const foldedRef = React.useRef<Set<number>>(new Set());
  React.useEffect(() => {
    let count = 0;
    let lastSeq = -1;
    for (const row of rowIndex.takeFolded(snapshot.transcript)) {
      if (foldedRef.current.has(row.seq)) continue;
      foldedRef.current.add(row.seq);
      count += 1;
      if (typeof row.seq === "number" && row.seq > lastSeq) lastSeq = row.seq;
    }
    if (count > 0)
      emitSignal(
        Signal.TRANSCRIPT_ROWS_SKIPPED,
        { count, reasons: { [TranscriptRowSkippedReason.FOLDED]: count }, last_seq: lastSeq },
        { pane_id: props.paneId },
      );
  }, [snapshot.transcript, snapshot.transcriptVersion, snapshot.sessionId, props.paneId, rowIndex]);

  const drawnRef = React.useRef<DrawnKeys>({ keyOfSeq: new Map(), positions: new Map() });

  const [, setScrollTick] = React.useState(0);
  const scrollRafRef = React.useRef<number | null>(null);

  React.useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const invalidate = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        setScrollTick((t) => t + 1);
      });
    };
    scroller.addEventListener("scroll", invalidate, { passive: true });
    const ro = new ResizeObserver(invalidate);
    ro.observe(scroller);
    invalidate();
    return () => {
      scroller.removeEventListener("scroll", invalidate);
      ro.disconnect();
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  });

  const rowObserverRef = React.useRef<ResizeObserver | null>(null);
  const observedBySeq = React.useRef<Map<number, { key: string; el: HTMLElement }>>(new Map());
  const elToKeyRef = React.useRef<WeakMap<Element, string>>(new WeakMap());
  React.useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      let changed = false;
      for (const entry of entries) {
        const key = elToKeyRef.current.get(entry.target);
        if (!key) continue;
        const el = entry.target as HTMLElement;
        const ht = measureRowHeight(el);
        if (ht > 0 && heightCache.current.get(key) !== ht) {
          heightCache.current.set(key, ht);
          for (const at of drawnRef.current.positions.get(key) ?? []) rowIndex.setHeight(at, ht);
          changed = true;
        }
      }
      if (changed) setScrollTick((t) => t + 1);
    });
    rowObserverRef.current = observer;
    return () => observer.disconnect();
  }, [rowIndex]);

  const windowedRegisterRow = React.useCallback(
    (seq: number, el: HTMLElement | null) => {
      registerRow(seq, el);
      const observer = rowObserverRef.current;
      const prev = observedBySeq.current.get(seq);
      if (prev) {
        observer?.unobserve(prev.el);
        elToKeyRef.current.delete(prev.el);
        observedBySeq.current.delete(seq);
      }
      if (!el) return;
      const key = drawnRef.current.keyOfSeq.get(seq);
      if (!key) return;
      const ht = measureRowHeight(el);
      if (ht > 0) {
        heightCache.current.set(key, ht);
        for (const at of drawnRef.current.positions.get(key) ?? []) rowIndex.setHeight(at, ht);
      }
      observedBySeq.current.set(seq, { key, el });
      elToKeyRef.current.set(el, key);
      observer?.observe(el);
    },
    [registerRow, rowIndex],
  );

  const scroller = scrollerRef.current;
  const hasScroller = scroller !== null && scroller.clientHeight > 0;
  const noWindowing =
    typeof window !== "undefined" &&
    (window as unknown as { __noTranscriptWindowing?: boolean }).__noTranscriptWindowing === true;
  let range: VisibleRange | null = null;
  if (!noWindowing && hasScroller) {
    range = rowIndex.visibleRange(scroller.scrollTop, scroller.clientHeight);
    viewportByKey.set(cacheKey, {
      scrollTop: scroller.scrollTop,
      clientHeight: scroller.clientHeight,
    });
    const atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= STICK_PX;
    if (atBottom) pinToLastRow(range, rows.length);
  } else if (!noWindowing) {
    const vp = viewportByKey.get(cacheKey);
    if (vp) range = rowIndex.visibleRange(vp.scrollTop, vp.clientHeight);
    else range = firstMountRange(rowIndex, typeof window !== "undefined" ? window.innerHeight : 0);
  }

  const sessionKey = snapshot.sessionId ?? "-";
  const tail = { boundary: 0, rows: meteredRows(liveTailOf(rows)) };
  const tailShown = useTailReveal(
    String(props.paneId),
    `${sessionKey}:${tail.boundary}`,
    tail.rows.map((row) => ({ text: row.text ?? "", key: `${row.role}:${sessionKey}:${row.seq}` })),
  );
  const shownBySeq = new Map(tail.rows.map((row, at) => [row.seq, tailShown[at]]));
  const start = startLine(snapshot);
  const visibleRows = range ? rows.slice(range.startIndex, range.endIndex + 1) : rows;
  drawnRef.current = drawnKeys(visibleRows, range ? range.startIndex : 0);
  return (
    <div ref={attachTo}>
      {start ? (
        <div
          data-session-start-line="1"
          style={{ color: "#62676f", marginBottom: 10, overflowWrap: "anywhere" }}
        >
          {start}
        </div>
      ) : null}
      {range ? <div data-windowing-spacer="top" style={{ height: range.topSpacerHeight }} /> : null}
      {visibleRows.map((row) => {
        const id = row.callKey ?? row.callId;
        const paired = id ? resultByCallId[id] : undefined;
        const progressEntry = id ? snapshot.progressByCallId[id] : undefined;
        return (
          <Row
            key={keyForRow(row)}
            row={row}
            paired={paired}
            progressText={progressEntry?.text ?? ""}
            progressEof={progressEntry?.eof ?? false}
            droppedLines={progressEntry?.droppedLines ?? 0}
            registerRow={windowedRegisterRow}
            paneId={props.paneId}
            sessionId={snapshot.sessionId}
            shown={shownBySeq.get(row.seq)}
            findMark={findMarkOf(row)}
          />
        );
      })}
      {range ? (
        <div data-windowing-spacer="bottom" style={{ height: range.bottomSpacerHeight }} />
      ) : null}
    </div>
  );
}
