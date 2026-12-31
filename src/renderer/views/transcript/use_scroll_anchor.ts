// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Transcript scroll: the one owner (UI sprint 102).
//
// Two behaviours, the ones the Architect asked for on 2026-09-15 (`83b20bd`) and that went
// missing on 2026-09-24 when Sprint 076 deleted boot.ts's autoscroll as "superseded" by
// this hook, which did not follow the bottom at all:
//
//   following — the user is at the bottom (within STICK_PX): new content scrolls into view;
//   reading   — the user has scrolled up: the row at the top of the view stays exactly where
//               it is while content grows or shrinks around it;
//   pinned    — the user clicked a card's header (a <summary>): that header stays where it is
//               while the card opens or closes, as far as the content allows. A close goes back to
//               the bottom if the view was following, or if it leaves the view there.
//
// A step or a new query of find (sprint 745) is the person's move too: `centre` puts the row in
// the middle of the view and holds it there as the row being read, following again only if that
// is the bottom. A row the windowing has not mounted is first scrolled near, by the height above
// it.
//
// Scrolling back to the bottom resumes following. The mode and position are saved per pane per
// view (`key`), so switching between the panes view and meta, which draw separate transcripts,
// comes back to the same place.
//
// Who scrolled (sprint 709). A `scroll` event does not say: rows mounting, a spacer resizing and
// the browser's own clamps move `scrollTop` too. Sprint 708 caught a 37,606-envelope open that
// wrote TRANSCRIPT_SCROLLED {cause user, following false} 2 ms after a 419-row commit, with no
// input, and never drew its last rows. Following therefore ends only on the person's input on the
// scroller: a `wheel`, a scrolling key (PageUp, PageDown, ArrowUp, ArrowDown, Home, End, Space)
// while the scroller or nothing else has focus, or a pointer held on the scroller (its scrollbar,
// or a drag in its content); and then only the scroll that input causes. Input arms the scroller
// for INPUT_MS, and each scroll it causes renews that, so a smooth scroll of several frames stays
// the person's. Any other scroll leaves the mode as it was, and the settle puts the view back where
// the mode says (the bottom while following).
//
// The scroller is the nearest ancestor of the mount div with overflow-y auto|scroll. Its
// `overflow-anchor` is set to `none` so Chromium's own anchoring does not race this hook.
//
// TRANSCRIPT_SCROLLED (vocabulary v0.13) says where the view sits after each move, and why:
// row_arrived (a commit), user, resized (a ResizeObserver settle), view_switch (shown again). A
// view_switch is written each time; the others only when at_bottom, following or pinned changed
// since the last record for this pane and view. The first draw writes nothing.

import { useCallback, useLayoutEffect, useRef } from "react";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";

export interface ScrollAnchor {
  registerRow: (seq: number, element: HTMLElement | null) => void;
  attachTo: (mount: HTMLElement | null) => void;
  scrollerRef: { readonly current: HTMLElement | null };
  centre: (seq: number, above: number) => void;
}

import { STICK_PX } from "../scroll_follow";
import { Signal, TranscriptScrolledCause } from "../../vocabulary/signals.gen";
export { STICK_PX };

const INPUT_MS = 250;
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
const SCROLL_UP_KEYS = new Set(["ArrowUp", "PageUp", "Home"]);

interface Saved {
  scrollTop: number;
  following: boolean;
}
const savedByKey = new Map<string, Saved>();

type ScrollCause = TranscriptScrolledCause;
interface Sits {
  at_bottom: boolean;
  following: boolean;
  pinned: boolean;
}
const reportedByKey = new Map<string, Sits>();

export function useScrollAnchor(key: string, paneId: number): ScrollAnchor {
  const rowRefs = useRef<Map<number, HTMLElement>>(new Map());
  const anchorSeqRef = useRef<number | null>(null);
  const anchorOffsetRef = useRef<number>(0);
  const scrollerRef = useRef<HTMLElement | null>(null);
  const followingRef = useRef<boolean>(savedByKey.get(key)?.following ?? true);
  const cleanupRef = useRef<(() => void) | null>(null);
  const pinRef = useRef<{ el: HTMLElement; offset: number; closing: boolean } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const seenTopRef = useRef<number | null>(null);
  const mountPoint = useRef<HTMLElement | null>(null);
  const isCentring = useRef<boolean>(false);
  const inputRef = useRef<{ at: number; held: boolean; scrolledHeld: boolean }>({
    at: Number.NEGATIVE_INFINITY,
    held: false,
    scrolledHeld: false,
  });
  const wheeledUpRef = useRef<boolean>(false);
  const inputArmed = useCallback((): boolean => {
    const input = inputRef.current;
    return input.held || performance.now() - input.at <= INPUT_MS;
  }, []);

  const findScroller = useCallback((mount: HTMLElement): HTMLElement | null => {
    let node: HTMLElement | null = mount.parentElement;
    while (node) {
      const style = window.getComputedStyle(node);
      if (style.overflowY === "auto" || style.overflowY === "scroll") return node;
      node = node.parentElement;
    }
    return null;
  }, []);

  const updateAnchor = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const scrollerTop = scroller.getBoundingClientRect().top;
    let bestSeq: number | null = null;
    let bestOffset = Number.NEGATIVE_INFINITY;
    let fallbackSeq: number | null = null;
    let fallbackOffset = Number.POSITIVE_INFINITY;
    for (const [seq, element] of rowRefs.current) {
      const offset = element.getBoundingClientRect().top - scrollerTop;
      if (offset <= 0 && offset > bestOffset) {
        bestSeq = seq;
        bestOffset = offset;
      }
      if (offset > 0 && offset < fallbackOffset) {
        fallbackSeq = seq;
        fallbackOffset = offset;
      }
    }
    const pickSeq = bestSeq !== null ? bestSeq : fallbackSeq;
    if (pickSeq !== null) {
      anchorSeqRef.current = pickSeq;
      anchorOffsetRef.current = bestSeq !== null ? bestOffset : fallbackOffset;
    }
  }, []);

  const write = useCallback((scroller: HTMLElement, top: number) => {
    scroller.scrollTop = top;
    seenTopRef.current = scroller.scrollTop;
  }, []);

  const report = useCallback(
    (cause: ScrollCause) => {
      const scroller = scrollerRef.current;
      if (!scroller || scroller.clientHeight === 0) return;
      const pin = pinRef.current;
      const now: Sits = {
        at_bottom: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= STICK_PX,
        following: followingRef.current,
        pinned: !!pin && pin.el.isConnected,
      };
      const last = reportedByKey.get(key);
      reportedByKey.set(key, now);
      if (!last) return;
      if (
        cause !== TranscriptScrolledCause.VIEW_SWITCH &&
        last.at_bottom === now.at_bottom &&
        last.following === now.following &&
        last.pinned === now.pinned
      )
        return;
      emitSignal(
        Signal.TRANSCRIPT_SCROLLED,
        {
          pane_id: paneId,
          at_bottom: now.at_bottom,
          following: now.following,
          pinned: now.pinned,
          cause,
        },
        { pane_id: paneId },
      );
    },
    [key, paneId],
  );

  const readUserScroll = useCallback(
    (scroller: HTMLElement) => {
      const input = inputRef.current;
      input.at = performance.now();
      if (input.held) input.scrolledHeld = true;
      const seen = seenTopRef.current;
      if (input.held && seen !== null && scroller.scrollTop !== seen)
        wheeledUpRef.current = scroller.scrollTop < seen;
      pinRef.current = null;
      isCentring.current = false;
      const following =
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= STICK_PX &&
        !wheeledUpRef.current;
      followingRef.current = following;
      seenTopRef.current = scroller.scrollTop;
      savedByKey.set(key, { scrollTop: scroller.scrollTop, following });
      updateAnchor();
      report(TranscriptScrolledCause.USER);
    },
    [key, updateAnchor, report],
  );

  const place = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientHeight === 0) return;
    const seen = seenTopRef.current;
    if (seen !== null && scroller.scrollTop !== seen && inputArmed()) readUserScroll(scroller);
    const pin = pinRef.current;
    if (pin && pin.el.isConnected) {
      const delta =
        pin.el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - pin.offset;
      if (delta !== 0) write(scroller, scroller.scrollTop + delta);
      const gap = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if (pin.closing && gap <= STICK_PX) {
        pinRef.current = null;
        followingRef.current = true;
        wheeledUpRef.current = false;
      }
      return;
    }
    if (followingRef.current) {
      write(scroller, scroller.scrollHeight);
      return;
    }
    if (anchorSeqRef.current === null) return;
    const anchor = rowRefs.current.get(anchorSeqRef.current);
    if (!anchor) return;
    if (isCentring.current)
      anchorOffsetRef.current = (scroller.clientHeight - anchor.getBoundingClientRect().height) / 2;
    const delta =
      anchor.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      anchorOffsetRef.current;
    if (delta !== 0) write(scroller, scroller.scrollTop + delta);
    if (!isCentring.current) return;
    isCentring.current = false;
    anchorOffsetRef.current =
      anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const following =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= STICK_PX;
    followingRef.current = following;
    wheeledUpRef.current = !following;
    savedByKey.set(key, { scrollTop: scroller.scrollTop, following });
    report(TranscriptScrolledCause.USER);
  }, [key, write, readUserScroll, inputArmed, report]);

  const centre = useCallback(
    (seq: number, above: number) => {
      const scroller = scrollerRef.current;
      const mount = mountPoint.current;
      if (!scroller || !mount || scroller.clientHeight === 0) return;
      pinRef.current = null;
      followingRef.current = false;
      wheeledUpRef.current = true;
      anchorSeqRef.current = seq;
      isCentring.current = true;
      if (!rowRefs.current.has(seq)) {
        const mountTop = mount.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        write(scroller, scroller.scrollTop + mountTop + above - scroller.clientHeight / 2);
      }
      place();
    },
    [write, place],
  );

  const settle = useCallback(
    (cause: ScrollCause) => {
      place();
      report(cause);
    },
    [place, report],
  );

  const scheduleSettle = useCallback(
    (cause: ScrollCause) => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        settle(cause);
      });
    },
    [settle],
  );

  const onScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientHeight === 0) return;
    if (scroller.scrollTop === seenTopRef.current) return;
    if (inputArmed()) {
      readUserScroll(scroller);
      return;
    }
    scheduleSettle(TranscriptScrolledCause.RESIZED);
  }, [readUserScroll, inputArmed, scheduleSettle]);

  const attachTo = useCallback(
    (mount: HTMLElement | null) => {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
      scrollerRef.current = null;
      mountPoint.current = mount;
      if (!mount) return;
      const scroller = findScroller(mount);
      if (!scroller) return;
      scrollerRef.current = scroller;
      scroller.style.overflowAnchor = "none";
      const saved = savedByKey.get(key);
      if (saved && !saved.following) {
        followingRef.current = false;
        write(scroller, saved.scrollTop);
      } else {
        followingRef.current = true;
        write(scroller, scroller.scrollHeight);
      }
      updateAnchor();
      report(TranscriptScrolledCause.VIEW_SWITCH);
      scroller.addEventListener("scroll", onScroll, { passive: true });
      const doc = scroller.ownerDocument;
      const onWheel = (event: WheelEvent): void => {
        inputRef.current.at = performance.now();
        if (event.deltaY < -0.5) wheeledUpRef.current = true;
        else if (event.deltaY > 0.5) wheeledUpRef.current = false;
      };
      scroller.addEventListener("wheel", onWheel, { passive: true });
      const onKey = (event: KeyboardEvent): void => {
        if (!SCROLL_KEYS.has(event.key)) return;
        const target = event.target as Node | null;
        const bare = target === doc.body || target === doc.documentElement || target === doc;
        if (!bare && (target === null || !scroller.contains(target))) return;
        inputRef.current.at = performance.now();
        wheeledUpRef.current = SCROLL_UP_KEYS.has(event.key);
      };
      doc.addEventListener("keydown", onKey, true);
      const onPointerDown = (event: PointerEvent): void => {
        const target = event.target as HTMLElement | null;
        if (target?.closest?.("summary")) return;
        inputRef.current.held = true;
        inputRef.current.scrolledHeld = false;
      };
      const onPointerUp = (): void => {
        const input = inputRef.current;
        if (!input.held) return;
        input.held = false;
        if (input.scrolledHeld) input.at = performance.now();
      };
      scroller.addEventListener("pointerdown", onPointerDown, { passive: true });
      doc.addEventListener("pointerup", onPointerUp, true);
      doc.addEventListener("pointercancel", onPointerUp, true);
      const onClick = (event: Event): void => {
        const summary = (event.target as HTMLElement | null)?.closest?.("summary");
        if (!summary || !mount.contains(summary)) return;
        const closing = summary.closest("details")?.open === true;
        isCentring.current = false;
        pinRef.current =
          closing && followingRef.current
            ? null
            : {
                el: summary as HTMLElement,
                offset: summary.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
                closing,
              };
      };
      mount.addEventListener("click", onClick, true);
      let lastHeight = scroller.clientHeight;
      const observer = new ResizeObserver(() => {
        const wasHidden = lastHeight === 0;
        lastHeight = scroller.clientHeight;
        if (wasHidden && lastHeight > 0) {
          const back = savedByKey.get(key);
          if (back && !back.following) {
            write(scroller, back.scrollTop);
            updateAnchor();
            report(TranscriptScrolledCause.VIEW_SWITCH);
            return;
          }
          place();
          report(TranscriptScrolledCause.VIEW_SWITCH);
          return;
        }
        if (followingRef.current) place();
        scheduleSettle(TranscriptScrolledCause.RESIZED);
      });
      observer.observe(scroller);
      observer.observe(mount);
      cleanupRef.current = () => {
        scroller.removeEventListener("scroll", onScroll);
        scroller.removeEventListener("wheel", onWheel);
        doc.removeEventListener("keydown", onKey, true);
        scroller.removeEventListener("pointerdown", onPointerDown);
        doc.removeEventListener("pointerup", onPointerUp, true);
        doc.removeEventListener("pointercancel", onPointerUp, true);
        inputRef.current.held = false;
        mount.removeEventListener("click", onClick, true);
        observer.disconnect();
        if (rafIdRef.current !== null) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
      };
    },
    [findScroller, key, onScroll, place, report, scheduleSettle, settle, updateAnchor, write],
  );

  useLayoutEffect(() => {
    scheduleSettle(TranscriptScrolledCause.ROW_ARRIVED);
  });

  const registerRow = useCallback((seq: number, element: HTMLElement | null) => {
    if (element) rowRefs.current.set(seq, element);
    else rowRefs.current.delete(seq);
  }, []);

  return { registerRow, attachTo, scrollerRef, centre };
}
