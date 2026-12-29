// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A CLI driver that refuses a turn for want of a sign-in opens the sign-in card (sprint 725): the
// refusal text, and the rule that only a refusal still standing once the queue is drained counts.
//
// Run: `npm run test:unit`

import { test, afterEach } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import type { FetchResult, SubstrateClient } from "../../transport/substrate_client";
import type { RecordEnvelope } from "../record_view/record_types";
import { isSignInRefusal } from "../record_view/sign_in_refusal";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { Signal } from "../../vocabulary/signals.gen";
import { bufferedSignals, clearBuffer } from "../../instrumentation/signal_emitter";

const CURSOR_REFUSAL =
  "RuntimeError: CommandLineResponder(cursor-agent) exit 1: Error: Authentication required. Please run 'agent login' first, or set CURSOR_API_KEY environment variable.";

function pane(viewOnly = false): RunController {
  const client = {
    fetchJson: (): Promise<FetchResult<unknown>> =>
      Promise.resolve({ ok: false, detail: "no" } as unknown as FetchResult<unknown>),
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const controller = new RunController(client);
  controller.paneId = 1;
  controller.catalog.cliLoginSupported = ["cursor-agent"];
  (controller as unknown as { patch(d: object): void }).patch({
    sessionId: "s_test",
    driver: "cursor-agent",
    viewOnly,
  });
  return controller;
}

const park = (seq: number, detail: string): RecordEnvelope => ({
  seq,
  kind: EnvelopeKind.Park,
  payload: { reason: "model_error", detail },
});

const fold = (controller: RunController) =>
  (
    controller as unknown as {
      fold: { handleEnvelope(s: string, e: RecordEnvelope): void; drainBatch(): void };
    }
  ).fold;

const prompts = (controller: RunController) =>
  controller.snapshot().transcript.filter((row) => row.kind === "AuthPrompt").length;

const prompted = () =>
  bufferedSignals()
    .filter((record) => String(record.name) === String(Signal.CLI_LOGIN_PROMPTED))
    .map((record) => record.payload);

afterEach(() => {
  clearBuffer();
  delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
});

void test("the refusal text: cursor-agent's, and Not logged in; other model errors are not", () => {
  assert.ok(isSignInRefusal(CURSOR_REFUSAL));
  assert.ok(isSignInRefusal("codex exit 1: Not logged in"));
  assert.ok(!isSignInRefusal("provider rate limited (429 Too Many Requests)"));
  assert.ok(!isSignInRefusal("Authentication required by the proxy"));
});

void test("a refused turn opens the sign-in card once, with because=refused", () => {
  clearBuffer();
  const controller = pane();
  fold(controller).handleEnvelope("s_test", park(5, CURSOR_REFUSAL));
  assert.strictEqual(prompts(controller), 1);
  assert.deepStrictEqual(prompted(), [{ pane_id: 1, driver: "cursor-agent", because: "refused" }]);
});

void test("a refusal a later turn end supersedes in the same drain opens nothing", () => {
  clearBuffer();
  const frames: (() => void)[] = [];
  (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (cb: () => void) => {
    frames.push(cb);
    return frames.length;
  };
  const controller = pane();
  fold(controller).handleEnvelope("s_test", park(5, CURSOR_REFUSAL));
  fold(controller).handleEnvelope("s_test", park(9, ""));
  frames.shift()!();
  assert.strictEqual(prompts(controller), 0);
  assert.deepStrictEqual(prompted(), []);
});

void test("a model error that is not a refusal, or a view-only pane, opens nothing", () => {
  clearBuffer();
  const controller = pane();
  fold(controller).handleEnvelope(
    "s_test",
    park(5, "provider rate limited (429 Too Many Requests)"),
  );
  const viewOnlyPane = pane(true);
  fold(viewOnlyPane).handleEnvelope("s_test", park(5, CURSOR_REFUSAL));
  assert.strictEqual(prompts(controller) + prompts(viewOnlyPane), 0);
  assert.deepStrictEqual(prompted(), []);
});
