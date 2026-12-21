// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The hook and window transport: readiness, reconnects and stale tab cancellation.

import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import type { CentreContext } from "../centre/centre_context";

const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/" });
const globals = globalThis as unknown as Record<string, unknown>;
globals.window = dom.window;
globals.document = dom.window.document;
globals.IS_REACT_ACT_ENVIRONMENT = true;

void test("watch readiness orders one read per opening and preserves refresh and cancellation", async () => {
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useShownFile } = await import("../centre/use_shown_file");
  const { initialEditorState } = await import("../editor_pane_state");
  const { createStore } = await import("../../surface/store");
  const { EditorState } = await import("@codemirror/state");
  const sent: { op: string; id: string; path?: string }[] = [];
  const port = {
    onmessage: null as null | ((e: { data: unknown }) => void),
    postMessage: (message: (typeof sent)[number]) => sent.push(message),
    addEventListener: () => undefined,
    close: () => undefined,
  };
  dom.window.dispatchEvent(
    new dom.window.MessageEvent("message", {
      source: dom.window as unknown as Window,
      data: { hostPort: { link: "window", window: 1 } },
      ports: [port as unknown as MessagePort],
    }),
  );
  const deliver = (data: unknown) => port.onmessage!({ data });
  const event = (id: string, type: string, data = "{}") =>
    deliver({ id, ev: "events", events: [{ type, data, lastEventId: "" }] });
  const latestWatch = () => sent.filter((message) => message.op === "events").at(-1)!.id;
  const reads = () =>
    sent.filter((message) => message.op === "fetch" && message.path!.includes("/file?"));
  const settle = () =>
    React.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 130));
    });
  const flush = () =>
    React.act(async () => {
      await Promise.resolve();
    });
  const editor = createStore(initialEditorState());
  const context = {
    paneId: 1,
    sessionId: "watch-test",
    editor,
    view: { current: null },
    shown: { current: null },
    host: { current: null },
    key: (rel: string) => `watch-test:${rel}`,
    unsaved: () => false,
    markUnsaved: () => undefined,
    against: () => null,
    takeJump: () => undefined,
    now: { current: {} },
  } as unknown as CentreContext;
  let active = "a.txt";
  function Probe() {
    useShownFile(context, { ...editor.getSnapshot(), active }, 0, 0, [], () => []);
    return null;
  }
  const root = createRoot(dom.window.document.createElement("div"));
  const render = (path: string) =>
    React.act(() => {
      active = path;
      root.render(React.createElement(Probe));
    });
  const answer = (id: string, text: string) =>
    deliver({
      id,
      ev: "response",
      status: 200,
      headers: [],
      bytes: new TextEncoder().encode(
        JSON.stringify({
          text,
          encoding: "utf-8",
          size: text.length,
          modified: 1,
          line_endings: "lf",
        }),
      ).buffer,
    });
  try {
    render("a.txt");
    await flush();
    assert.equal(reads().length, 0, "no read before the snapshot handshake");
    event(latestWatch(), "ready");
    await settle();
    assert.equal(reads().length, 1, "initial ready produces only the initial read");
    for (const path of ["b.txt", "c.txt", "b.txt"]) {
      render(path);
      event(latestWatch(), "ready");
      await settle();
    }
    assert.equal(reads().length, 4, "four openings produce four reads");
    event(latestWatch(), "message", JSON.stringify({ changes: [{ path: "elsewhere.txt" }] }));
    await settle();
    assert.equal(reads().length, 4);
    event(latestWatch(), "message", JSON.stringify({ changes: [{ path: "b.txt" }] }));
    event(latestWatch(), "message", JSON.stringify({ changes: [{ path: "b.txt" }] }));
    await settle();
    assert.equal(reads().length, 5, "real change bursts coalesce");
    deliver({ id: latestWatch(), ev: "retry", ms: 1 });
    deliver({ id: latestWatch(), ev: "ended", fatal: false });
    await settle();
    event(latestWatch(), "ready");
    await settle();
    assert.equal(reads().length, 6, "reconnect resynchronizes");
    render("waiting.txt");
    const abandonedWatch = latestWatch();
    render("next.txt");
    event(abandonedWatch, "ready");
    event(latestWatch(), "ready");
    await flush();
    assert.equal(reads().length, 7);
    assert.ok(!reads().some((message) => message.path!.includes("waiting.txt")));
    await React.act(async () => {
      await Promise.resolve();
      answer(reads()[0].id, "stale");
    });
    assert.equal(editor.getSnapshot().file, null, "old replies cannot update the new tab");
    await React.act(async () => {
      await Promise.resolve();
      answer(reads().at(-1)!.id, "current");
    });
    assert.equal(editor.getSnapshot().file?.text, "current");
    render("fallback.txt");
    deliver({ id: latestWatch(), ev: "retry", ms: 1 });
    deliver({ id: latestWatch(), ev: "ended", fatal: false });
    await settle();
    assert.equal(reads().length, 8, "watch failure releases the initial read");
    event(latestWatch(), "ready");
    await settle();
    assert.equal(reads().length, 9, "recovery after fallback refreshes the blind interval");
    context.shown.current = "fallback.txt";
    context.unsaved = () => true;
    Object.assign(context.host, { current: dom.window.document.createElement("div") });
    context.view.current = {
      state: EditorState.create({ doc: "local dirty text" }),
    } as unknown as CentreContext["view"]["current"];
    await React.act(async () => {
      await Promise.resolve();
      answer(reads().at(-1)!.id, "disk change");
    });
    assert.equal(context.view.current!.state.doc.toString(), "local dirty text");
  } finally {
    React.act(() => root.unmount());
    for (const request of sent.filter((message) => message.op === "fetch"))
      deliver({ id: request.id, ev: "failed" });
    await flush();
  }
});
