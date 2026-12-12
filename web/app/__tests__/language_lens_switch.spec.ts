// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The language lens's header follows the pane's switch (sprint 703).
//
// The header reads the switch from the pane's controller. Turning it off from the header patches
// the controller's `languageEnabled`; nothing the stream store holds changes with it, so a header
// read during an unrelated render stayed "language on". This pins two things in jsdom with React
// 18.3.1 and a real RunController: the header draws the flip with no other change, and a controller
// patch that leaves the switch alone renders the lens no more than once (the lens does not follow
// every envelope of a streaming pane).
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

type Mods = {
  React: typeof import("react");
  client: typeof import("react-dom/client");
  lens: typeof import("../LanguageLens");
  controller: typeof import("../../controller/run_controller");
};
let m: Mods;
before(async () => {
  m = {
    React: await import("react"),
    client: await import("react-dom/client"),
    lens: await import("../LanguageLens"),
    controller: await import("../../controller/run_controller"),
  };
});

type FetchJson = (
  path: string,
  opts?: { method?: string; body?: unknown },
) => Promise<{ ok: true; data: unknown }>;
const answer = (data: unknown): Promise<{ ok: true; data: unknown }> =>
  Promise.resolve({ ok: true, data });
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

/** A controller bound to a session whose PATCH answers the switch the request asked for. */
async function boundController(): Promise<InstanceType<Mods["controller"]["RunController"]>> {
  const fetchJson: FetchJson = (path, opts) => {
    if (opts?.method === "PATCH")
      return answer({ language: (opts.body as { language: boolean }).language });
    if (path === "/api/session") return answer({ session_id: "s_lens" });
    return answer({});
  };
  const client = {
    fetchJson,
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  };
  const ctl = new m.controller.RunController(
    client as unknown as ConstructorParameters<Mods["controller"]["RunController"]>[0],
  );
  await ctl.openSession({ driver: "d" });
  assert.strictEqual(ctl.snapshot().sessionId, "s_lens");
  return ctl;
}

function mount(ctl: InstanceType<Mods["controller"]["RunController"]>): {
  header: () => string;
  renders: () => number;
  click: () => void;
} {
  const { React, client, lens } = m;
  (dom.window as unknown as { __vm: unknown }).__vm = { get: () => ctl };
  const box = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(box);
  let commits = 0;
  const root = client.createRoot(box);
  React.act(() => {
    root.render(
      React.createElement(
        React.Profiler,
        {
          id: "lens",
          onRender: () => {
            commits += 1;
          },
        },
        React.createElement(lens.LanguageLens, { paneId: 1 }),
      ),
    );
  });
  const switchEl = () =>
    Array.from(box.querySelectorAll("span")).find((el) =>
      /^language (on|off)$/.test(el.textContent ?? ""),
    );
  return {
    header: () => switchEl()?.textContent ?? "",
    renders: () => commits,
    click: () => {
      React.act(() => {
        switchEl()?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
      });
    },
  };
}

void test("the header draws the off state when the switch is turned off from it, with nothing else changing", async () => {
  const ctl = await boundController();
  const view = mount(ctl);
  assert.strictEqual(view.header(), "language on");
  view.click();
  await m.React.act(settle);
  assert.strictEqual(ctl.snapshot().languageEnabled, false);
  assert.strictEqual(view.header(), "language off");
  view.click();
  await m.React.act(settle);
  assert.strictEqual(ctl.snapshot().languageEnabled, true);
  assert.strictEqual(view.header(), "language on");
});

void test("a controller change that leaves the switch alone does not render the lens", async () => {
  const ctl = await boundController();
  const view = mount(ctl);
  const before = view.renders();
  m.React.act(() => {
    for (let at = 0; at < 50; at++) ctl.noteLine(`line ${at}`);
  });
  assert.strictEqual(view.renders(), before, "50 transcript patches rendered the lens");
  await m.React.act(() => ctl.setLanguage(false));
  assert.strictEqual(view.renders(), before + 1, "the flip rendered the lens once");
  assert.strictEqual(view.header(), "language off");
});
