// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The meta view's stream follows the bottom until the user scrolls up (UI sprint 158): the
// transcript's rule (useScrollAnchor, sprint 102) for meta's stream scroller
// (web/views/MetaView.tsx), whose rows do not register with useScrollAnchor. At the bottom (within
// STICK_PX), new rows scroll into view; scrolled up, the view stays where it is; back at the
// bottom, it follows again. Rows are only appended below, so holding scrollTop holds the row being
// read.

// Distance from the bottom, in px, that still counts as "at the bottom": the transcript
// (useScrollAnchor, sprint 102) and the meta view's stream (followBottom, sprint 158) share it.
export const STICK_PX = 24;

const attached = new WeakSet<HTMLElement>();
const stops = new WeakMap<HTMLElement, () => void>();

/** Sprint 430: stop following now, as a scroll up does; for a jump to a row (the editor's ACTIVITY
 *  ◂), where the scroll event that would say so comes a frame later than the rows the jump draws.
 */
export function stopFollowing(scroller: HTMLElement): void {
  stops.get(scroller)?.();
}

/** Sprint 710: stop following before a seq is selected inside the meta view `from` sits in (a
 *  stream row, a side-graph segment). The inspector opens under the row; a scroller still following
 *  would carry the view to the bottom as it grew, 298 px in the gate's run, and the row selected
 *  would move up the view or out of it. A click is not a scroll, so no scroll event says the follow
 *  ended; the follow resumes when the view is scrolled to the bottom. */
export function stopFollowingStream(from: Element): void {
  const scroller = from
    .closest("[data-meta-view]")
    ?.querySelector<HTMLElement>("[data-stream-scroll]");
  if (scroller) stopFollowing(scroller);
}

export function followBottom(scroller: HTMLElement): void {
  if (attached.has(scroller)) return;
  attached.add(scroller);
  let following = true;
  let own = -1; // the scrollTop this module last wrote, so its scroll event is not the user's
  stops.set(scroller, () => {
    following = false;
  });
  const toBottom = () => {
    if (!following || scroller.clientHeight === 0) return;
    scroller.scrollTop = scroller.scrollHeight;
    own = scroller.scrollTop;
  };
  scroller.addEventListener(
    "scroll",
    () => {
      if (scroller.clientHeight === 0) return;
      if (scroller.scrollTop === own) return;
      following = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= STICK_PX;
    },
    { passive: true },
  );
  new MutationObserver(toBottom).observe(scroller, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  new ResizeObserver(toBottom).observe(scroller);
  toBottom();
}
