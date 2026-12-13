// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Transcript scroll: the one owner (UI sprint 102).
//
// Two behaviours, the ones the Architect asked for on 2026-09-15 (`83b20bd`) and that went
// missing on 2026-09-24 when Sprint 076 deleted reveal.ts's autoscroll as "superseded" by
// this hook, which did not follow the bottom at all:
//
//   following — the user is at the bottom (within STICK_PX): new content scrolls into view;
//   reading   — the user has scrolled up: the row at the top of the view stays exactly where
//               it is while content grows or shrinks around it;
//   pinned    — the user clicked a card's header (a <summary>): that header stays exactly where
//               it is while the card opens or closes, in either mode (Sprint 075's caret pin).
//               While pinned, the transcript keeps at least the height it had at the click
//               (bottom padding), so closing a card near the end cannot make the browser clamp
//               scrollTop and drag the header: caret_pin failed 1 run in 3-4 since before sprint
//               102 for exactly that (914 → 696 px of content in a 246 px view, scrollTop clamped
//               from 457 to 450). The padding goes when the user scrolls.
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
}

// Distance from the bottom, in px, that still counts as "at the bottom" (shared with the stream).
import { STICK_PX } from "../../views/scroll_follow";
import { Signal, TranscriptScrolledCause } from "../../vocabulary/signals.gen";
export { STICK_PX };

// How long input arms the scroller, and how long after the last scroll it caused. A wheel's, a
// key's or a scrollbar's scroll events come within a few frames of the input and, while it
// animates, each frame; 250 ms is 15 frames at 60 Hz. A layout shift that lands in that window
// after a person's input reads as theirs.
const INPUT_MS = 250;
// The keys a focused scroller scrolls on (the browser's keyboard scrolling).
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
// The last place reported per pane per view, so a remount knows it is a return.
const reportedByKey = new Map<string, Sits>();

export function useScrollAnchor(key: string, paneId: number): ScrollAnchor {
  const rowRefs = useRef<Map<number, HTMLElement>>(new Map());
  const anchorSeqRef = useRef<number | null>(null);
  const anchorOffsetRef = useRef<number>(0);
  const scrollerRef = useRef<HTMLElement | null>(null);
  const followingRef = useRef<boolean>(savedByKey.get(key)?.following ?? true);
  const cleanupRef = useRef<(() => void) | null>(null);
  // The clicked header and its viewport offset; held until the user scrolls.
  const pinRef = useRef<{ el: HTMLElement; offset: number; height: number } | null>(null);
  const mountRef = useRef<HTMLElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  // The scrollTop this hook last wrote or read. While input arms the scroller, a different one at
  // settle time is the person's scroll, its event not yet dispatched: settle reads it first rather
  // than writing over it (2026-10-14: a render in the same frame as a scroll to the bottom held the
  // old reading place and the scroll was lost; transcript_follow's switch step failed one run in
  // five). With no input, a scroll event at this value is this hook's own write, and a different
  // one is a layout move.
  const seenTopRef = useRef<number | null>(null);
  // The person's input on the scroller: when it last happened (or last caused a scroll), and
  // whether a pointer is held on it. `scrolledHeld` says the held pointer has moved the view.
  const inputRef = useRef<{ at: number; held: boolean; scrolledHeld: boolean }>({
    at: Number.NEGATIVE_INFINITY,
    held: false,
    scrolledHeld: false,
  });
  // Which way the person's input goes: true for a wheel up, an up key or a pointer drag that moved
  // the view up, false for the other way. It comes from the input (its sign, its key), not from
  // where `scrollTop` ended: a layout clamp lands in the window of a wheel down to the bottom
  // (2026-12-05: the content shrank 72 px 9 ms after the wheel, and the clamp read as a scroll up).
  // Read in readUserScroll so a slow scroll-up at the bottom releases follow (the 2026-11-21
  // bottom-stutter bug) while a layout move does not.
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

  // The anchor is the row straddling the top of the viewport: the largest offset still ≤ 0
  // (a tool card's wrapper sits slightly above its header, so "smallest offset ≥ 0" would
  // pick the row below the card the user is looking at). Fallback: the first row below.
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

  // Put the view where the mode says: the bottom when following, the anchor row's old
  // viewport offset when reading. A hidden scroller (clientHeight 0) is left alone.
  const write = useCallback((scroller: HTMLElement, top: number) => {
    scroller.scrollTop = top;
    seenTopRef.current = scroller.scrollTop;
  }, []);

  // Write TRANSCRIPT_SCROLLED for where the view now sits. A hidden scroller says nothing.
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
      if (!last) return; // the first draw of this pane's transcript in this view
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

  // The person's input moved the view: hold nothing they scrolled away from, follow again at the
  // bottom.
  const readUserScroll = useCallback(
    (scroller: HTMLElement) => {
      const input = inputRef.current;
      // a scroll the input caused renews the arm: a smooth scroll is several events
      input.at = performance.now();
      if (input.held) input.scrolledHeld = true;
      const seen = seenTopRef.current;
      if (input.held && seen !== null && scroller.scrollTop !== seen)
        wheeledUpRef.current = scroller.scrollTop < seen; // a drag has no sign of its own
      if (pinRef.current) {
        pinRef.current = null; // the user scrolled: the clicked header is no longer held
        if (mountRef.current) mountRef.current.style.paddingBottom = "";
      }
      // A scroll up by the person releases follow even within STICK_PX of the bottom, so a slow
      // scroll-up at the bottom is not snapped back (2026-11-21: the bottom-stutter bug). Only a
      // scroll their input caused gets here, so a programmatic or layout move (resume, a view
      // switch, rows mounting) does not read as an up-scroll and keeps following. A scroll down to
      // the bottom clears the flag and follow resumes.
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
      const mount = mountRef.current;
      if (mount) {
        const pad = parseFloat(mount.style.paddingBottom || "0") || 0;
        const need = Math.max(0, pin.height - (scroller.scrollHeight - pad));
        if (need !== pad) mount.style.paddingBottom = need ? `${need}px` : "";
      }
      const delta =
        pin.el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - pin.offset;
      if (delta !== 0) write(scroller, scroller.scrollTop + delta);
      return;
    }
    if (followingRef.current) {
      write(scroller, scroller.scrollHeight);
      return;
    }
    if (anchorSeqRef.current === null) return;
    const anchor = rowRefs.current.get(anchorSeqRef.current);
    if (!anchor) return;
    const delta =
      anchor.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      anchorOffsetRef.current;
    if (delta !== 0) write(scroller, scroller.scrollTop + delta);
  }, [write, readUserScroll, inputArmed]);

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
    if (!scroller || scroller.clientHeight === 0) return; // hidden: keep the saved state
    // A scroll event at the place this hook last wrote or read changed nothing: its own write's
    // event. It must not renew the input window, or a streaming pane's writes would keep the
    // scroller armed for good, and a layout clamp would then read as the person's.
    if (scroller.scrollTop === seenTopRef.current) return;
    if (inputArmed()) {
      readUserScroll(scroller);
      return;
    } // the person's input caused it
    // Layout moved it (rows mounted, a spacer resized, a clamp): the mode stands, and the settle
    // puts the view back where it says, the bottom while following.
    scheduleSettle(TranscriptScrolledCause.RESIZED);
  }, [readUserScroll, inputArmed, scheduleSettle]);

  const attachTo = useCallback(
    (mount: HTMLElement | null) => {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
      scrollerRef.current = null;
      mountRef.current = mount;
      if (!mount) return;
      const scroller = findScroller(mount);
      if (!scroller) return;
      scrollerRef.current = scroller;
      scroller.style.overflowAnchor = "none";
      // Restore this pane+view's saved place. The ref fires after the rows are in the DOM. The
      // restore goes through `write`, so its scroll event is known as this hook's: read as the
      // user's, it measured the bottom after the layout had moved (an area mounted under the
      // transcript between the write and its event) and stopped following (2026-11-05,
      // transcript_follow's switch step).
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
      // The person's input arms the scroller (see "Who scrolled" above). A real wheel-up releases
      // follow even at the bottom, so a slow scroll-up there is honoured; a wheel-down clears it so
      // follow resumes.
      const doc = scroller.ownerDocument;
      const onWheel = (event: WheelEvent): void => {
        inputRef.current.at = performance.now();
        if (event.deltaY < -0.5) wheeledUpRef.current = true;
        else if (event.deltaY > 0.5) wheeledUpRef.current = false;
      };
      scroller.addEventListener("wheel", onWheel, { passive: true });
      // A scrolling key scrolls the focused scroller, or the last one pressed when nothing has
      // focus (the document body is the target then). A key in another field scrolls nothing here.
      const onKey = (event: KeyboardEvent): void => {
        if (!SCROLL_KEYS.has(event.key)) return;
        const target = event.target as Node | null;
        const bare = target === doc.body || target === doc.documentElement || target === doc;
        if (!bare && (target === null || !scroller.contains(target))) return;
        inputRef.current.at = performance.now();
        wheeledUpRef.current = SCROLL_UP_KEYS.has(event.key);
      };
      doc.addEventListener("keydown", onKey, true);
      // A pointer held on the scroller drags its scrollbar or its content. A press on a card header
      // is the pin's click, not a scroll, and a press that never moves the view does not arm the
      // scroller after it.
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
      // A click on a card header pins it before the card opens or closes (capture: before the
      // <details> toggles and the layout changes).
      const onClick = (event: Event): void => {
        const summary = (event.target as HTMLElement | null)?.closest?.("summary");
        if (!summary || !mount.contains(summary)) return;
        pinRef.current = {
          el: summary as HTMLElement,
          offset: summary.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
          height: scroller.scrollHeight,
        };
      };
      mount.addEventListener("click", onClick, true);
      // Content that grows outside a React commit (a card opened, a font loaded) and a scroller
      // that changes size (window resize, a view shown again) both settle the view.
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
        // The callback runs after layout and before paint, so placing the view here draws the frame
        // at the bottom while following; placed from the next animation frame, the grown content
        // was drawn once below the fold.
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

  return { registerRow, attachTo, scrollerRef };
}
