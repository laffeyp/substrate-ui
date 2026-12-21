// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The meta view's stream follows the bottom until the user scrolls up (UI sprint 158): the
// transcript's rule (useScrollAnchor, sprint 102) for meta's stream scroller
// (src/renderer/views/MetaView.tsx), whose rows do not register with useScrollAnchor. At the bottom
// (within STICK_PX), new rows scroll into view; scrolled up, the view stays where it is; back at
// the bottom, it follows again. Rows are only appended below, so holding scrollTop holds the row
// being read.

export const STICK_PX = 24;

const attached = new WeakSet<HTMLElement>();
const stops = new WeakMap<HTMLElement, () => void>();

export function stopFollowing(scroller: HTMLElement): void {
  stops.get(scroller)?.();
}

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
  let own = -1;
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
