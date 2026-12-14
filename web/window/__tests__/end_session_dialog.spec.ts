// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Regression coverage for end-session dialog pane ownership and confirmation behavior.

import assert from "node:assert/strict";
import { before, test, type TestContext } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { PaneRegistry } from "../../controller";
import { bufferedSignals, clearBuffer } from "../../instrumentation/signal_emitter";
import {
  pickRow,
  rowsFor,
  setEndSessionOpener,
  setText,
  setTitleOf,
} from "../../surface/input/input_draft";
import type { FetchOpts, StreamHandlers, SubstrateClient } from "../../transport/substrate_client";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { DialogClosedOutcome, Signal } from "../../vocabulary/signals.gen";
import { Dialogs } from "../Dialogs";
import { dialogs, openEndSession } from "../dialog_state";

const browser = new JSDOM("<!doctype html><html><body></body></html>");
const globals = Object.assign(globalThis, {
  window: browser.window,
  document: browser.window.document,
  IS_REACT_ACT_ENVIRONMENT: true,
});

let createRoot: typeof import("react-dom/client").createRoot;
before(async () => {
  ({ createRoot } = await import("react-dom/client"));
});

function clientFor(sessionId: string): SubstrateClient {
  let stream: StreamHandlers | undefined;
  return {
    fetchJson<Result>(path: string, options?: FetchOpts) {
      const sessionPath = "/api/session/" + sessionId;
      assert.equal(options?.method, "POST");
      if (path === "/api/session")
        return Promise.resolve({ ok: true, data: { session_id: sessionId } as Result });
      if (path === sessionPath + "/interrupt?tier=hard")
        return Promise.resolve({ ok: true, data: { interrupted: true, landed: true } as Result });
      assert.equal(path, sessionPath + "/end");
      assert.deepEqual(options?.body, { source: "user_end" });
      assert.ok(stream);
      stream.onEnvelope({
        seq: 1,
        t: 1,
        kind: EnvelopeKind.SessionEnded,
        payload: { reason: "user_end" },
      });
      return Promise.resolve({ ok: true, data: {} as Result });
    },
    streamRecord(id, _since, handlers) {
      assert.equal(id, sessionId);
      stream = handlers;
      handlers.onOpen?.();
      return () => {
        stream = undefined;
      };
    },
    streamRecordByPath() {
      throw new Error("The dialog fixture follows sessions by ID");
    },
  };
}

async function mountDialog(context: TestContext) {
  const registry = new PaneRegistry({ makeClient: (paneId) => clientFor("s_" + paneId) });
  const first = registry.spawn(1);
  const second = registry.spawn(2);
  const endedSessions: (string | null | undefined)[] = [];
  const stopObserving = registry.onEvent(({ tag, paneId }) => {
    if (tag === String(Signal.SESSION_ENDED_LOCAL))
      endedSessions.push(registry.get(paneId)?.snapshot().sessionId);
  });
  Object.assign(globals.window, { __vm: registry });
  const releaseTitle = setTitleOf((paneId) => "pane " + paneId);
  const releaseOpener = setEndSessionOpener(openEndSession);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  context.after(() => {
    act(() => root.unmount());
    dialogs.set({ open: null });
    releaseOpener();
    releaseTitle();
    stopObserving();
    registry.drop(1);
    registry.drop(2);
    container.remove();
  });

  await first.attach.openSession({ driver: "deterministic" });
  await second.attach.openSession({ driver: "deterministic" });
  registry.setActive(2);
  clearBuffer();
  act(() => root.render(createElement(Dialogs, { defaultFontSize: 13 })));
  setText(2, "/");
  const exitRow = rowsFor(2).find((row) => row.cmd === "/exit");
  assert.ok(exitRow);
  act(() => pickRow(2, exitRow));
  assert.match(container.textContent ?? "", /End session pane 2\?/);

  async function click(label: string): Promise<void> {
    const control = [...container.querySelectorAll("span")].find(
      (span) => span.textContent === label,
    );
    assert.ok(control, label);
    await act(() => {
      control.click();
      return Promise.resolve();
    });
  }

  return { container, registry, first, second, endedSessions, click };
}

function endTrace() {
  const observed: readonly string[] = [
    Signal.DIALOG_OPENED,
    Signal.DIALOG_CLOSED,
    Signal.TURN_INTERRUPTED,
    Signal.SESSION_END_REQUESTED,
    Signal.SESSION_ENDED_LOCAL,
  ];
  return bufferedSignals()
    .filter(({ name }) => observed.includes(name))
    .map(({ name, pane_id: paneId, payload }) => ({ name, paneId, payload }));
}

void test("confirming after focus moves ends the originating pane", async (testRun) => {
  const { container, registry, first, second, endedSessions, click } = await mountDialog(testRun);
  const opened = dialogs.getSnapshot();
  const copy = container.textContent;
  const firstBefore = first.snapshot();
  registry.setActive(1);
  await click("end session");

  const trace = endTrace();
  assert.deepEqual(
    trace.filter(({ name }) => name === String(Signal.SESSION_ENDED_LOCAL)),
    [{ name: Signal.SESSION_ENDED_LOCAL, paneId: 2, payload: { reason: "user_end" } }],
  );
  assert.deepEqual(endedSessions, ["s_2"]);
  assert.deepEqual(
    trace.map(({ name, paneId }) => [name, paneId]),
    [
      [Signal.DIALOG_OPENED, null],
      [Signal.DIALOG_CLOSED, null],
      [Signal.TURN_INTERRUPTED, 2],
      [Signal.SESSION_END_REQUESTED, 2],
      [Signal.SESSION_ENDED_LOCAL, 2],
    ],
  );
  assert.deepEqual(
    trace.find(({ name }) => name === String(Signal.SESSION_END_REQUESTED))?.payload,
    {
      session_id: "s_2",
      reason: "user_end",
    },
  );
  assert.deepEqual(trace.find(({ name }) => name === String(Signal.DIALOG_CLOSED))?.payload, {
    dialog: "end-session",
    outcome: DialogClosedOutcome.CONFIRMED,
  });
  assert.deepEqual(opened, { open: "end-session", title: "pane 2", paneId: 2 });
  assert.match(copy ?? "", /stops the current turn.*keeps the record.*starts a new run/i);
  assert.equal(dialogs.getSnapshot().open, null);
  assert.equal(container.textContent, "");
  assert.equal(registry.active(), first);
  assert.equal(first.snapshot(), firstBefore);
  assert.equal(second.snapshot().sessionId, null);
  assert.equal(second.snapshot().endedReason, "user_end");
});

void test("cancelling the end dialog leaves both panes alone", async (testRun) => {
  const { registry, first, second, click } = await mountDialog(testRun);
  const firstBefore = first.snapshot();
  const secondBefore = second.snapshot();
  registry.setActive(1);
  await click("cancel esc");

  assert.equal(dialogs.getSnapshot().open, null);
  assert.deepEqual(endTrace().slice(1), [
    {
      name: Signal.DIALOG_CLOSED,
      paneId: null,
      payload: { dialog: "end-session", outcome: DialogClosedOutcome.CANCELLED },
    },
  ]);
  assert.equal(first.snapshot(), firstBefore);
  assert.equal(second.snapshot(), secondBefore);
});

void test("confirming with a missing origin only closes the dialog", async (testRun) => {
  const { registry, first, click } = await mountDialog(testRun);
  const firstBefore = first.snapshot();
  registry.drop(2);
  await click("end session");

  assert.equal(dialogs.getSnapshot().open, null);
  assert.deepEqual(endTrace().slice(1), [
    {
      name: Signal.DIALOG_CLOSED,
      paneId: null,
      payload: { dialog: "end-session", outcome: DialogClosedOutcome.CONFIRMED },
    },
  ]);
  assert.equal(first.snapshot(), firstBefore);
});
