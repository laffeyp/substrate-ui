// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Attaching a pane to another session clears the background tasks the pane showed for the session before it, as
// opening a session does: the tasks belong to a session, and the next refresh is up to three seconds away.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { SessionController } from "../../vm/session_controller";
import type { FetchResult, SubstrateClient } from "../../transport/substrate_client";
import type { BackgroundTaskRow, Snapshot } from "../../vm/types";

void test("attaching another session leaves no background task of the session before it", async () => {
  const client = {
    fetchJson: (path: string): Promise<FetchResult<unknown>> => Promise.resolve(path === "/api/session/s_second"
      ? { ok: true, data: { session_id: "s_second", status: "parked" } }
      : { ok: true, data: {} }),
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const ctl = new SessionController(client);
  ctl.paneId = 1;
  const task = { task_id: "t_1" } as unknown as BackgroundTaskRow;
  (ctl as unknown as { patch(d: Partial<Snapshot>): void }).patch({ sessionId: "s_first", backgroundTasks: [task] });
  await ctl.attachExisting("s_second");
  assert.strictEqual(ctl.snapshot().sessionId, "s_second");
  assert.deepStrictEqual(ctl.snapshot().backgroundTasks, []);
});
