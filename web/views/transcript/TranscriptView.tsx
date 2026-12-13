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

import * as React from "react";
import { usePaneView } from "../../surface/use_pane_view";
import { Row } from "./TranscriptRow";
import { useScrollAnchor } from "./use_scroll_anchor";
import { RowIndex, keyForRow, type VisibleRange } from "./transcript_row_index";
import { liveTailOf, meteredRows, useTailReveal } from "./text_reveal";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import type { PaneView, TranscriptRow } from "../../controller";
import { Signal, TranscriptRowSkippedReason } from "../../vocabulary/signals.gen";
import { STICK_PX } from "../scroll_follow";

interface TranscriptViewProps {
  paneId: number;
  view: "terminal" | "reveal";
}

// UI sprint 144: "session started with <model> at <workspace>", the transcript's first line, so an
// empty pane shows where the conversation will appear. The home folder is written `~`.
function startLine(snapshot: PaneView): string | null {
  if (!snapshot.driver) return null;
  const path = snapshot.workspacePath;
  // A per-session sandbox lives at <state>/sessions/<session id>/workspace; its path says nothing
  // a user needs, so it reads as what it is, before the session opens and after.
  const ownSandbox =
    !!path && !!snapshot.sessionId && path.endsWith(`/sessions/${snapshot.sessionId}/workspace`);
  const where =
    path && !ownSandbox ? path.replace(/^\/Users\/[^/]+/, "~") : "a per-session sandbox";
  return `session started with ${snapshot.driver} at ${where}`;
}

// --- Windowing helpers ---

function measureRowHeight(el: HTMLElement): number {
  const mt = parseFloat(el.style.marginTop || "0") || 0;
  return el.getBoundingClientRect().height + mt;
}

// The height cache and the last viewport, kept per pane+view across unmounts (sprint 536). A view
// switch (terminal → reveal → terminal) unmounts the transcript, so a component ref would lose the
// cache; the remount would then re-measure every off-screen row from its estimate to its real
// height and the restored scroll position would shift. These module-level maps survive the switch,
// keyed the same `${view}:${paneId}` way useScrollAnchor's savedByKey/reportedByKey are.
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

/** Ends `range` at the last row with no spacer below it: a pane at the bottom draws the rows that
 * are arriving. */
function pinToLastRow(range: VisibleRange, rowCount: number): void {
  if (range.endIndex >= rowCount - 1) return;
  range.endIndex = rowCount - 1;
  range.bottomSpacerHeight = 0;
}

/** Sprint 676: the rows a pane draws the first time it is shown, before its scroller exists. A pane
 *  starts at the bottom (useScrollAnchor follows it), so the view is the last `viewportHeight` px
 *  of the rows. The scroller's own height is not known until it is attached, and the next frame
 *  windows from it; until then `viewportHeight` is the window's, which no pane exceeds, so every
 *  row that will be in view is drawn and the estimate errs toward more rows. Sprint 724: the total
 *  is the index's own (`totalHeight`), where it was rebuilt from the last window's rows. */
function firstMountRange(index: RowIndex, viewportHeight: number): VisibleRange {
  const range = index.visibleRange(
    Math.max(0, index.totalHeight() - viewportHeight),
    viewportHeight,
  );
  pinToLastRow(range, index.rows.length);
  return range;
}

// Sprint 724: the index of a pane's transcript, kept for as long as the array it reads is, per pane
// and view (each keeps its own measured heights). A view switch unmounts the transcript; the index
// it leaves reads on from where it stopped when the pane is shown again, so a switch reads the rows
// that came while the pane was away and not every row again. It is held by the array, so the rows
// go when the controller's array does.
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

/** The drawn rows' keys by seq, and their positions by key: what the row observer reads to name a
 * measured row. */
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

// --- Component ---

export function TranscriptView(props: TranscriptViewProps): React.ReactElement | null {
  const snapshot = usePaneView(props.paneId);
  const { registerRow, attachTo, scrollerRef } = useScrollAnchor(
    `${props.view}:${props.paneId}`,
    props.paneId,
  );
  const resultByCallId = snapshot.resultByCallId;
  // Height cache: row key → last measured height (including marginTop). Kept per pane+view across
  // unmounts, so a view switch does not lose it (sprint 536; see the module-level maps above).
  const cacheKey = `${props.view}:${props.paneId}`;
  const heightCache = React.useRef<Map<string, number>>(getHeightCache(cacheKey));
  // Sprint 723: the drawn rows and their heights, kept between renders and extended by the rows a
  // frame appended; the controller's transcript array grows in place, so a render that filtered and
  // summed all of it cost the record's size.
  const rowIndex = rowIndexFor(snapshot.transcript, cacheKey, heightCache.current);
  rowIndex.sync(snapshot.transcript);
  const rows: TranscriptRow[] = rowIndex.rows;
  // T4 (v0.12): a tool result is drawn inside its call's card, not as a row. Sprint 532: the newly
  // folded results of one snapshot change are one TRANSCRIPT_ROWS_SKIPPED batch, not one record
  // each; last_seq advances T4's answered high-water (electron/main/invariants).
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

  // The keys of the rows drawn, so the wrapped registerRow and the row observer can name a row by
  // its seq or its key (sprint 724: only the rows drawn, where the index held every row).
  const drawnRef = React.useRef<DrawnKeys>({ keyOfSeq: new Map(), positions: new Map() });

  // A tick that forces a re-render when scroll position or row heights change.
  const [, setScrollTick] = React.useState(0);
  const scrollRafRef = React.useRef<number | null>(null);

  // Listen to scroll and viewport-resize on the scroller element so the visible window updates.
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

  // One ResizeObserver watches every mounted row; height changes update the cache and re-render.
  const rowObserverRef = React.useRef<ResizeObserver | null>(null);
  // The rows observed, by seq: a row that leaves the window is named by its seq alone (its key is
  // no longer among the rows drawn), so the key and the element are kept here until it unmounts,
  // and the observer lets go of the element then.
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

  // Wraps the scroll anchor's registerRow: measures on mount, observes for resize, unobserves on
  // unmount.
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

  // Compute which rows are near the viewport.
  const scroller = scrollerRef.current;
  const hasScroller = scroller !== null && scroller.clientHeight > 0;
  // A gate that reads the transcript's content, not its windowing, sets this seam to render every
  // row. Without it the windowing below (sprint 529) leaves off-screen rows as spacers, out of the
  // DOM, so a gate that counts or reads rows by DOM query misses the windowed-out ones. Production
  // never sets it; the W1 load gate (long_session_open) leaves it unset and so exercises the real
  // windowed path.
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
    // First render, before attachTo wires the scroller. On a remount from a view switch the
    // pane+view has a remembered viewport and a surviving height cache, so window from them:
    // off-screen rows stay in the spacer and are not briefly mounted and re-measured — the
    // re-measure (estimate → real) is what shifted the restored scroll position across a switch
    // (sprint 536). On the first ever mount, with no remembered viewport, window from an estimate
    // at the bottom, the pane's default position (sprint 676; it drew every row before, 6.6 s at
    // 193,605 envelopes). The windowed range from the scroller's own height takes over next frame.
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
          />
        );
      })}
      {range ? (
        <div data-windowing-spacer="bottom" style={{ height: range.bottomSpacerHeight }} />
      ) : null}
    </div>
  );
}
