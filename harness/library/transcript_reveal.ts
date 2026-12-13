// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Reveal transcript content as a person reading would (sprint 710).
//
// Playwright's `scrollIntoViewIfNeeded` (and the scroll `click` and `screenshot` do first) sets
// `scrollTop` from the protocol, which is no input. Since sprint 709 the transcript stops following
// the bottom only on the person's input (`web/views/transcript/use_scroll_anchor.ts`): a scroll
// that comes from nowhere is put back where the mode says, the bottom while following. A gate that
// revealed a tool card that way was undone at once and its screenshot read 0 ink pixels
// (`tool_output_formatted`, 2026-12-05).
//
// `revealByWheel` scrolls the way a person does: the pointer over the element's scroller, then
// wheel events, measuring where the element sits after each until it is in view. A wheel up
// releases the follow, so the view then stays where the wheel left it; a wheel down to the bottom
// follows again. An element already in view is left alone, so a following transcript that shows it
// is not scrolled. What a gate reveals outside a transcript (the editor's markdown view, a tree)
// keeps `scrollIntoViewIfNeeded`: nothing there follows.

import type { Locator, Page } from "playwright";

/** The attribute that marks the element being revealed while the page's scripts below look for it.
 */
const MARK = "data-reveal-target";

/** In-page: the scrollers `el` sits in, the nearest first. The transcript's anchor takes the
 *  nearest `overflow-y: auto|scroll` ancestor; a code box with `overflow-x: auto` computes
 *  `overflow-y: auto` too, so only an ancestor that has something to scroll counts. The scripts are
 *  strings run by `evaluate`, which the protocol runs and the page's policy does not see: a closure
 *  passed to Playwright would arrive with tsx's `__name` helper, which the page lacks, wherever it
 *  names an inner function. The element is found by `MARK`, which `revealByWheel` sets. */
const SCROLLERS_OF = `const scrollersOf = (el) => {
  const found = [];
  let n = el.parentElement;
  while (n) {
    const st = getComputedStyle(n);
    if ((st.overflowY === "auto" || st.overflowY === "scroll") && n.scrollHeight > n.clientHeight + 1) found.push(n);
    n = n.parentElement;
  }
  return found;
};`;

/** In-page: how far the next thing to bring in is from where a reader has it (`dy`, positive:
 *  scroll down), and where to put the pointer so the wheel acts on that scroller and not on a box
 *  inside it. The scrollers nest (a long read's code box scrolls inside the transcript), so the
 *  outermost goes first: it brings the next scroller's box into view, and each inner one brings the
 *  next in, the last the element. A thing that fits its view is wanted wholly inside it; a taller
 *  one, with its top in the upper part of the view. */
const NEED = `(() => {
  ${SCROLLERS_OF}
  const el = document.querySelector('[${MARK}]');
  const chain = el ? scrollersOf(el) : [];
  if (!chain.length) {
    const b = el ? el.getBoundingClientRect() : null;
    return { found: false, dy: 0, x: 0, y: 0, inside: !!b && b.bottom > 0 && b.top < window.innerHeight, tops: '', where: b ? 'no scroller; element at ' + Math.round(b.top) + '+' + Math.round(b.height) + 'px of a ' + window.innerHeight + 'px window' : 'the element is not marked' };
  }
  const pad = 4;
  let pick = null;
  for (let at = chain.length - 1; at >= 0 && !pick; at -= 1) {
    const sc = chain[at], t = at === 0 ? el : chain[at - 1];
    const s = sc.getBoundingClientRect(), r = t.getBoundingClientRect();
    const top = Math.max(s.top, 0), bottom = Math.min(s.bottom, window.innerHeight);
    let dy = 0;
    if (r.height <= s.height - 2 * pad) {
      if (r.top < s.top + pad) dy = r.top - (s.top + pad);
      else if (r.bottom > s.bottom - pad) dy = r.bottom - (s.bottom - pad);
    } else if (r.top < s.top || r.top > s.top + s.height / 2) dy = r.top - (s.top + pad);
    if (Math.abs(dy) > 2 || at === 0) pick = { sc, s, r, dy, top, bottom, last: at === 0 };
  }
  const y = (pick.top + pick.bottom) / 2;
  const xs = [pick.s.left + 4, pick.s.left + 10, pick.s.right - 12, pick.s.left + pick.s.width / 2];
  let x = xs[0];
  for (const cx of xs) {
    let n = document.elementFromPoint(cx, y);
    while (n && n !== pick.sc) {
      const st = getComputedStyle(n);
      if ((st.overflowY === "auto" || st.overflowY === "scroll") && n.scrollHeight > n.clientHeight + 1) break;
      n = n.parentElement;
    }
    if (n === pick.sc) { x = cx; break; }
  }
  const attrs = Array.from(pick.sc.attributes).map((a) => a.name).filter((a) => a.startsWith('data-')).join(' ');
  const where = 'scroller <' + pick.sc.tagName.toLowerCase() + ' ' + attrs + '> at ' + Math.round(pick.s.top) + '+' + Math.round(pick.s.height) + 'px, scrollTop ' + Math.round(pick.sc.scrollTop) + ' of ' + pick.sc.scrollHeight + '; its target at ' + Math.round(pick.r.top) + '+' + Math.round(pick.r.height) + 'px; pointer ' + x + ',' + Math.round(y);
  return { found: true, dy: pick.dy, x, y, inside: pick.r.top >= pick.s.top && pick.r.bottom <= pick.s.bottom, tops: chain.map((sc) => sc.scrollTop).join(','), where };
})()`;

/** In-page: resolve, with the scroller's `scrollTop`, once it has held its place for four animation
 *  frames, as a wheel's scroll animates over several. */
const STILL = `new Promise((resolve) => {
  ${SCROLLERS_OF}
  const el = document.querySelector('[${MARK}]');
  const chain = el ? scrollersOf(el) : [];
  let last = '', still = 0, frames = 0;
  const step = () => {
    const at = chain.map((sc) => sc.scrollTop).join(',');
    still = at === last ? still + 1 : 0;
    last = at;
    if (still >= 4 || ++frames > 180) resolve(at); else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
})`;

/** `inside`: the element lies wholly in the view; `tops`: every scroller's `scrollTop`, as `STILL`
 * returns them; `where`: the geometry, for the error. */
interface Need {
  found: boolean;
  dy: number;
  x: number;
  y: number;
  inside: boolean;
  tops: string;
  where: string;
}

/** A wheel of this much or less is as close as the element needs to be: the scroll animation lands
 * on whole pixels. */
const CLOSE_ENOUGH_PX = 2;
const MAX_WHEELS = 8;

/** Scroll the first element `target` matches into its scroller's view by the person's input, a real
 *  wheel over the scroller. An element no ancestor scrolls (a transcript shorter than its view) is
 *  in view or not at all. Throws when the element is not in the page, is out of view with nothing
 *  to scroll, or the wheel does not bring it in. */
export async function revealByWheel(win: Page, target: Locator): Promise<void> {
  const el = target.first();
  await el.waitFor({ state: "attached", timeout: 10_000 });
  await el.evaluate((node, mark) => {
    node.setAttribute(mark, "1");
  }, MARK);
  try {
    await wheelUntilInView(win, target.toString());
  } finally {
    await win
      .evaluate(
        `document.querySelectorAll('[${MARK}]').forEach((n) => n.removeAttribute('${MARK}'))`,
      )
      .catch(() => undefined);
  }
}

async function wheelUntilInView(win: Page, what: string): Promise<void> {
  let placed = "";
  for (let wheel = 0; wheel <= MAX_WHEELS; wheel += 1) {
    const need = await win.evaluate<Need>(NEED);
    if (!need.found) {
      // Nothing scrolls: the page lays it out where it is, which is in view or not at all.
      if (need.inside) return;
      throw new Error(
        `revealByWheel: ${what} is out of view and no ancestor scrolls (${need.where})`,
      );
    }
    if (Math.abs(need.dy) <= CLOSE_ENOUGH_PX || (need.inside && wheel > 0 && need.tops === placed))
      return;
    if (wheel === MAX_WHEELS)
      throw new Error(
        `revealByWheel: ${what} still ${need.dy.toFixed(0)}px from view after ${MAX_WHEELS} wheels (${need.where})`,
      );
    await win.mouse.move(need.x, need.y);
    await win.mouse.wheel(0, need.dy);
    placed = await win.evaluate<string>(STILL);
  }
}
