// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// An end the daemon refuses because the record is damaged (410, failure class `record_torn`) leaves
// the pane on its session and says so in the transcript; any other refusal closes the pane as
// before.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import type { FetchResult, SubstrateClient } from "../../transport/substrate_client";

const DETAIL =
  "This session's record is damaged at line 35, where seq 35 was expected. Nothing was written to it.";

function controllerAnswering(answer: FetchResult<unknown>): RunController {
  const client = {
    fetchJson: (): Promise<FetchResult<unknown>> => Promise.resolve(answer),
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const pane = new RunController(client);
  pane.paneId = 1;
  (pane as unknown as { patch(change: { sessionId: string }): void }).patch({
    sessionId: "s_test",
  });
  return pane;
}

void test("an end refused for a damaged record keeps the session and says why", async () => {
  const pane = controllerAnswering({
    ok: false,
    status: 410,
    failureClass: "record_torn",
    detail: DETAIL,
  });
  await pane.attach.endSession("user_exit");
  assert.strictEqual(pane.snapshot().sessionId, "s_test");
  assert.deepStrictEqual(
    pane.snapshot().transcript.map((row) => `${row.role}:${row.text}`),
    [`warning:session not ended: ${DETAIL}`],
  );
});

void test("any other refused end closes the pane as before", async () => {
  const pane = controllerAnswering({
    ok: false,
    status: 500,
    failureClass: "http_error",
    detail: "boom",
  });
  await pane.attach.endSession("user_exit");
  assert.strictEqual(pane.snapshot().sessionId, null);
  assert.strictEqual(pane.snapshot().transcript.length, 0);
});
