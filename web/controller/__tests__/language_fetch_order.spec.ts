// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The language view applies only the latest fetch (UI sprint 172).
//
// The refresh queued after one turn can be in flight when the next turn's `Returned` queues
// another; if the earlier fetch resolves last, its older view must not replace the newer one.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import type { FetchResult, SubstrateClient } from "../../transport/substrate_client";
import type { LanguageView } from "../projections/projection_types";

function view(last_seq: number): LanguageView {
  return { lines: [], lanes: { model: {}, user: {} }, shifts: [], changes: [], last_seq };
}

test("an earlier fetch that resolves last does not replace the later view", async () => {
  const pending: ((r: FetchResult<unknown>) => void)[] = [];
  const client = {
    fetchJson: () =>
      new Promise<FetchResult<unknown>>((resolve) => {
        pending.push(resolve);
      }),
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const ctl = new RunController(client);
  (ctl as unknown as { patch(d: { sessionId: string }): void }).patch({ sessionId: "s_test" });
  const language = (ctl as unknown as { projections: { loadLanguage(): Promise<void> } })
    .projections;
  const load = language.loadLanguage.bind(language);
  const first = load();
  const second = load();
  pending[1]({ ok: true, data: view(52) });
  await second;
  pending[0]({ ok: true, data: view(30) });
  await first;
  assert.strictEqual(ctl.snapshot().language?.last_seq, 52);
});
