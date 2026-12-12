// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The transcript stops following the bottom only on the person's input (sprint 709).
//
// Sprint 708 caught a long session's open that wrote TRANSCRIPT_SCROLLED {cause user, following
// false} 2 ms after a 419-row commit, with no wheel or key, and never drew its last rows:
// `useScrollAnchor` read a `scroll` event it had not caused as the person's. This pins the release
// rule in jsdom with React 18.3.1 and the real hook, over a scroller whose layout the spec controls
// (jsdom has none): a scroll with no input leaves following as it was and the settle puts the view
// back at the bottom; a wheel, a scrolling key or a held pointer, followed by the scroll it causes,
// ends following; input that has gone quiet arms nothing.
//
// Run: `npm run test:unit`

import { before, test } from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

// react-dom reads the DOM when it loads, so the DOM is set up first.
const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const globals = globalThis as unknown as Record<string, unknown>;
for (const name of [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "Node",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
]) {
  if (!(name in globals) || name === "window" || name === "document")
    globals[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
globals.IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout engine and no ResizeObserver; the hook only observes, and the spec drives the
// settles itself.
globals.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

// The clock the hook reads for its input window; the spec moves it.
let clock = 1_000_000;
Object.defineProperty(globalThis, "performance", {
  value: { now: () => clock },
  configurable: true,
});

type Mods = {
  React: typeof import("react");
  client: typeof import("react-dom/client");
  anchor: typeof import("../transcript/useScrollAnchor");
  sdd: typeof import("../../instrumentation/signal_emitter");
  gen: typeof import("../../vocabulary/signals.gen");
};
let m: Mods;
before(async () => {
  m = {
    React: await import("react"),
    client: await import("react-dom/client"),
    anchor: await import("../transcript/useScrollAnchor"),
    sdd: await import("../../instrumentation/signal_emitter"),
    gen: await import("../../vocabulary/signals.gen"),
  };
});

const CLIENT_HEIGHT = 200;
const frames = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));
let serial = 0;

interface Scrolled {
  at_bottom: boolean;
  following: boolean;
  pinned: boolean;
  cause: import("../../vocabulary/signals.gen").TranscriptScrolledCause;
}
interface Rig {
  scroller: HTMLElement;
  summary: HTMLElement;
  /** Content grows (or shrinks) and the pane commits, as a batch of rows does. */
  commit(next: number): Promise<void>;
  /** The content changes height with no commit, as spacers resize; the browser clamps `scrollTop`
   * and fires its event. */
  resize(next: number): void;
  /** The view moves without the person: rows mounting or a spacer resizing, then the scroll event.
   */
  layoutMove(top: number): Promise<void>;
  /** The view moves and its scroll event fires, as the browser's does after an input. */
  scrollTo(top: number): void;
  top(): number;
  records(): Scrolled[];
}

/** The real hook over a scroller of `height` px of content in a 200 px view, at the bottom,
 * followed. */
async function rig(height: number): Promise<Rig> {
  const { React, client, anchor, sdd, gen } = m;
  clock += 10_000; // every case starts with no input in the window
  sdd.clearBuffer();
  const scroller = dom.window.document.createElement("div");
  scroller.style.overflowY = "auto";
  dom.window.document.body.appendChild(scroller);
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
  serial += 1;
  const key = `terminal:${serial}`;
  const Probe = (): ReturnType<typeof React.createElement> => {
    const a = anchor.useScrollAnchor(key, serial);
    return React.createElement(
      "div",
      { ref: a.attachTo },
      React.createElement(
        "details",
        null,
        React.createElement("summary", { "data-probe-summary": "1" }, "card"),
      ),
    );
  };
  const root = client.createRoot(scroller);
  React.act(() => {
    root.render(React.createElement(Probe));
  });
  await frames();
  assert.strictEqual(top, content - CLIENT_HEIGHT, "attached at the bottom");
  const fire = (): void => {
    scroller.dispatchEvent(new dom.window.Event("scroll"));
  };
  return {
    scroller,
    summary: scroller.querySelector("summary") as HTMLElement,
    async commit(next: number) {
      content = next;
      React.act(() => {
        root.render(React.createElement(Probe));
      });
      await frames();
    },
    resize(next: number) {
      content = next;
    },
    async layoutMove(t: number) {
      top = t;
      fire();
      await frames();
    },
    scrollTo(t: number) {
      top = t;
      fire();
    },
    top: () => top,
    records: () =>
      sdd
        .bufferedSignals()
        .filter((r) => r.name === String(gen.Signal.TRANSCRIPT_SCROLLED))
        .map((r) => r.payload as unknown as Scrolled),
  };
}

const wheel = (r: Rig, deltaY: number): void => {
  r.scroller.dispatchEvent(new dom.window.WheelEvent("wheel", { deltaY, bubbles: true }));
};
const key = (name: string, target: EventTarget): void => {
  target.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: name, bubbles: true }));
};
const press = (target: EventTarget): void => {
  target.dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true }));
};
const release = (): void => {
  dom.window.document.dispatchEvent(new dom.window.Event("pointerup", { bubbles: true }));
};

void test("a scroll with no input during commits keeps following, and the view returns to the bottom", async () => {
  const r = await rig(1000);
  // a 419-row commit's layout move, 700 px above the bottom, no wheel or key
  await r.layoutMove(100);
  assert.strictEqual(r.top(), 800, "the settle put the view back at the bottom");
  await r.commit(1400);
  assert.strictEqual(r.top(), 1200, "the next commit still follows");
  await r.layoutMove(0);
  await r.commit(1800);
  assert.strictEqual(r.top(), 1600);
  assert.deepStrictEqual(
    r.records().filter((s) => !s.following),
    [],
    "no record says following ended",
  );
  assert.deepStrictEqual(
    r.records().filter((s) => s.cause === m.gen.TranscriptScrolledCause.USER),
    [],
    "no record names the person",
  );
});

void test("a wheel up releases following, and the view then stays where the person put it", async () => {
  const r = await rig(1000);
  wheel(r, -120);
  r.scrollTo(700);
  await frames();
  const released = r.records().filter((s) => s.cause === m.gen.TranscriptScrolledCause.USER);
  assert.strictEqual(released.length, 1);
  assert.strictEqual(released[0].following, false);
  assert.strictEqual(released[0].at_bottom, false);
  await r.commit(1400);
  assert.strictEqual(r.top(), 700, "reading: a commit does not move the view");
});

void test("a layout clamp inside a wheel down's window does not read as a scroll up", async () => {
  const r = await rig(1000);
  wheel(r, -120);
  r.scrollTo(700);
  await frames();
  wheel(r, 120);
  r.scrollTo(800);
  // sprint 709: the content shrank 72 px 9 ms after the wheel, and the browser clamped scrollTop
  // down
  clock += 9;
  r.resize(928);
  r.scrollTo(728);
  await frames();
  const last = r
    .records()
    .filter((s) => s.cause === m.gen.TranscriptScrolledCause.USER)
    .pop();
  assert.strictEqual(last?.following, true);
  assert.strictEqual(last?.at_bottom, true);
});

void test("a wheel down to the bottom resumes following", async () => {
  const r = await rig(1000);
  wheel(r, -120);
  r.scrollTo(700);
  await frames();
  wheel(r, 120);
  r.scrollTo(800);
  await frames();
  const last = r
    .records()
    .filter((s) => s.cause === m.gen.TranscriptScrolledCause.USER)
    .pop();
  assert.strictEqual(last?.following, true);
  await r.commit(1400);
  assert.strictEqual(r.top(), 1200);
});

for (const name of ["PageUp", "ArrowUp", "Home"]) {
  void test(`${name} with nothing focused, then its scroll, releases following`, async () => {
    const r = await rig(1000);
    key(name, dom.window.document.body);
    r.scrollTo(name === "Home" ? 0 : 700);
    await frames();
    const released = r.records().filter((s) => s.cause === m.gen.TranscriptScrolledCause.USER);
    assert.strictEqual(released.length, 1);
    assert.strictEqual(released[0].following, false);
  });
}

void test("a scrolling key with the scroller focused releases following", async () => {
  const r = await rig(1000);
  key("PageUp", r.summary);
  r.scrollTo(600);
  await frames();
  assert.strictEqual(
    r.records().filter((s) => s.cause === m.gen.TranscriptScrolledCause.USER && !s.following)
      .length,
    1,
  );
});

void test("a key that does not scroll, or a scrolling key in another field, arms nothing", async () => {
  const r = await rig(1000);
  const field = dom.window.document.createElement("textarea");
  dom.window.document.body.appendChild(field);
  key("a", dom.window.document.body);
  key("ArrowUp", field);
  await r.layoutMove(300);
  assert.strictEqual(r.top(), 800);
  assert.deepStrictEqual(
    r.records().filter((s) => !s.following),
    [],
  );
});

void test("a pointer held on the scroller, with the scroll it causes, releases following", async () => {
  const r = await rig(1000);
  press(r.scroller); // the scrollbar
  r.scrollTo(500);
  await frames();
  release();
  const released = r.records().filter((s) => s.cause === m.gen.TranscriptScrolledCause.USER);
  assert.strictEqual(released.length, 1);
  assert.strictEqual(released[0].following, false);
});

void test("a press on a card header is the pin's click and arms no scroll", async () => {
  const r = await rig(1000);
  press(r.summary);
  await r.layoutMove(300);
  release();
  assert.strictEqual(r.top(), 800);
  assert.deepStrictEqual(
    r.records().filter((s) => !s.following),
    [],
  );
});

void test("input that has gone quiet arms nothing: a later scroll with no input is layout", async () => {
  const r = await rig(1000);
  wheel(r, -120);
  clock += 1000; // the wheel's scroll never came, or came and ended a second ago
  await r.layoutMove(200);
  assert.strictEqual(r.top(), 800);
  assert.deepStrictEqual(
    r.records().filter((s) => !s.following),
    [],
  );
});

void test("one input's scroll that runs on over several frames stays the person's", async () => {
  const r = await rig(1000);
  wheel(r, -120);
  r.scrollTo(790);
  clock += 200; // inside the window of the last scroll it caused
  r.scrollTo(700);
  clock += 200;
  r.scrollTo(600);
  await frames();
  assert.strictEqual(r.top(), 600);
  const released = r.records().filter((s) => s.cause === m.gen.TranscriptScrolledCause.USER);
  assert.strictEqual(released[released.length - 1].following, false);
  assert.strictEqual(released[released.length - 1].at_bottom, false);
});
