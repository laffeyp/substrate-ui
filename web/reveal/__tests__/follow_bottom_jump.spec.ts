// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A selection inside the meta stream holds while it follows the bottom (sprint 710).
//
// A click on a stream row (or a side-graph segment) opens the seq's inspector under the row. The
// stream scroller was still following, so the rows it drew carried the view to the bottom: in the
// gate's run the row moved 298 px up the view. `stopFollowingStream` ends the follow before the
// selection, as `openSeq` (the editor's ◂) already did through `stopFollowing`. This pins, over a
// scroller whose layout the spec controls (jsdom has none): growth under a following scroller
// carries the view down; after `stopFollowingStream` it does not; a scroll back to the bottom
// follows again; and the scroller found is the one in the same meta view, not another pane's.
//
// Run: `npm run test:unit`

import { before, test } from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const globals = globalThis as unknown as Record<string, unknown>;
for (const name of ["window", "document", "HTMLElement", "Node", "MutationObserver", "Event"]) {
  if (!(name in globals) || name === "window" || name === "document")
    globals[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
// jsdom has no ResizeObserver; the module only observes, and the spec drives the layout itself.
globals.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

let mod: typeof import("../follow_bottom");
before(async () => {
  mod = await import("../follow_bottom");
});

const CLIENT_HEIGHT = 200;
const settleMutations = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

interface Rig {
  view: HTMLElement;
  scroller: HTMLElement;
  row: HTMLElement;
  /** An inspector's worth of content opens under the row: the scroller grows, as a selection makes
   * it. */
  grow(by: number): Promise<void>;
  /** The person scrolls to `top`: the view moves and its scroll event fires. */
  scrollTo(top: number): void;
  top(): number;
}

/** A meta view holding a stream scroller of `height` px, followed, with its view at the bottom. */
function rig(height: number): Rig {
  const doc = dom.window.document;
  const view = doc.createElement("div");
  view.setAttribute("data-meta-view", "1");
  const scroller = doc.createElement("div");
  scroller.setAttribute("data-stream-scroll", "1");
  const row = doc.createElement("div");
  row.setAttribute("data-stream-row", "35");
  scroller.appendChild(row);
  view.appendChild(scroller);
  doc.body.appendChild(view);
  let content = height;
  let top = 0;
  Object.defineProperty(scroller, "scrollHeight", { get: () => content, configurable: true });
  Object.defineProperty(scroller, "clientHeight", { get: () => CLIENT_HEIGHT, configurable: true });
  Object.defineProperty(scroller, "scrollTop", {
    get: () => top,
    set: (v: number) => {
      top = Math.max(0, Math.min(v, content - CLIENT_HEIGHT));
    },
    configurable: true,
  });
  mod.followBottom(scroller); // at the bottom: scrollTop = scrollHeight - CLIENT_HEIGHT
  return {
    view,
    scroller,
    row,
    async grow(by: number) {
      content += by;
      // the inspector's nodes: the mutation the follow reacts to
      scroller.appendChild(doc.createElement("div"));
      await settleMutations();
    },
    scrollTo(to: number) {
      scroller.scrollTop = to;
      scroller.dispatchEvent(new dom.window.Event("scroll"));
    },
    top: () => top,
  };
}

void test("a following stream carries the view to the bottom when a selection grows it", async () => {
  const r = rig(1000);
  assert.strictEqual(r.top(), 800, "followed to the bottom at the start");
  await r.grow(300);
  assert.strictEqual(r.top(), 1100, "the growth carried the view down by the inspector's height");
});

void test("stopFollowingStream before the selection: the growth leaves the view where it was", async () => {
  const r = rig(1000);
  mod.stopFollowingStream(r.row);
  await r.grow(300);
  assert.strictEqual(r.top(), 800, "the view held");
});

void test("a scroll back to the bottom follows again", async () => {
  const r = rig(1000);
  mod.stopFollowingStream(r.row);
  await r.grow(300);
  r.scrollTo(1100); // the bottom of the grown content
  await r.grow(100);
  assert.strictEqual(r.top(), 1200, "back at the bottom, new content is followed");
});

void test("the scroller found is the one in the same meta view", async () => {
  const mine = rig(1000);
  const other = rig(1000);
  mod.stopFollowingStream(mine.row);
  await mine.grow(300);
  await other.grow(300);
  assert.strictEqual(mine.top(), 800, "this view's stream stopped following");
  assert.strictEqual(other.top(), 1100, "another pane's stream still follows");
});

void test("an element outside any meta view stops nothing", async () => {
  const r = rig(1000);
  const stray = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(stray);
  mod.stopFollowingStream(stray);
  await r.grow(300);
  assert.strictEqual(r.top(), 1100, "the stream still follows");
});
