// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A row the controller makes without a record entry takes its seq from one minter that counts down
// from -1: two rows made in one millisecond never share a seq, and a row placed before an envelope
// names it in `before`, not in a fractional seq.
//
// Run: `npm run test:unit`

import { test, mock, afterEach } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import type { FetchResult, SubstrateClient } from "../../transport/substrate_client";
import type { RecordEnvelope, TranscriptRow } from "../record_view/record_types";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";

const refusal = {
  ok: false,
  detail: "no",
  failureClass: "client_error",
} as unknown as FetchResult<unknown>;

function paneController(answer: FetchResult<unknown> = refusal): RunController {
  const client = {
    fetchJson: (): Promise<FetchResult<unknown>> => Promise.resolve(answer),
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const pane = new RunController(client);
  pane.paneId = 1;
  (pane as unknown as { patch(d: { sessionId: string }): void }).patch({ sessionId: "s_test" });
  return pane;
}
const handle = (pane: RunController, env: RecordEnvelope) =>
  (pane as unknown as { handleEnvelope(s: string, e: RecordEnvelope): void }).handleEnvelope(
    "s_test",
    env,
  );
const local = (pane: RunController): TranscriptRow[] =>
  pane.snapshot().transcript.filter((row) => row.seq < 1);
const before = (row: TranscriptRow): number | undefined => (row as { before?: number }).before;

afterEach(() => mock.restoreAll());

void test("two control rows made in one millisecond have two seqs", () => {
  mock.method(Date, "now", () => 1_700_000_000_000);
  const pane = paneController();
  pane.noteLine("first");
  pane.noteLine("second");
  const seqs = local(pane).map((row) => row.seq);
  assert.strictEqual(seqs.length, 2);
  assert.strictEqual(new Set(seqs).size, 2);
});

void test("a rename failure and an auth card made in one millisecond have two seqs", async () => {
  mock.method(Date, "now", () => 1_700_000_000_000);
  const pane = paneController();
  await pane.renameSession("new name");
  pane.openAuthPrompt("claude");
  const seqs = local(pane).map((row) => row.seq);
  assert.deepStrictEqual(
    local(pane).map((row) => row.kind),
    ["RenameFailed", "AuthPrompt"],
  );
  assert.strictEqual(new Set(seqs).size, 2);
});

void test("every local row has a seq that is a negative integer, and no seq repeats", async () => {
  mock.method(Date, "now", () => 1_700_000_000_000);
  const pane = paneController();
  await pane.submitLine("one");
  await pane.submitLine("two");
  await pane.submitLine("/nosuch");
  await pane.submitLine("/help");
  pane.noteLine("note");
  await pane.interruptTurn();
  const seqs = local(pane).map((row) => row.seq);
  assert.ok(seqs.length >= 8, `rows: ${seqs.length}`);
  for (const seq of seqs) assert.ok(Number.isInteger(seq) && seq < 0, `seq ${seq}`);
  assert.strictEqual(new Set(seqs).size, seqs.length);
});

void test("the seqs count down from -1 for the controller's life", () => {
  const pane = paneController();
  pane.noteLine("a");
  pane.noteLine("b");
  pane.noteLine("c");
  assert.deepStrictEqual(
    local(pane).map((row) => row.seq),
    [-1, -2, -3],
  );
});

void test("a model failure's row sits before its Returned and names it in `before`", () => {
  const pane = paneController();
  handle(pane, {
    seq: 12,
    kind: EnvelopeKind.Returned,
    payload: { reason: "model_error", detail: "provider answered 502" },
  });
  const rows = pane.snapshot().transcript;
  const failure = rows.find((row) => row.kind === "ModelError");
  assert.ok(failure);
  assert.ok(Number.isInteger(failure.seq) && failure.seq < 0, `seq ${failure.seq}`);
  assert.strictEqual(before(failure), 12);
  assert.strictEqual(rows.filter((row) => !Number.isInteger(row.seq)).length, 0);
});

void test("an orphaned tool call's row sits before its RunFinalised and names it in `before`", () => {
  const pane = paneController();
  handle(pane, {
    seq: 3,
    kind: EnvelopeKind.ToolCall,
    payload: { tool: "read_file", call_id: "c0", args: [] },
  });
  handle(pane, { seq: 4, kind: EnvelopeKind.RunFinalised, payload: {} });
  const orphan = pane.snapshot().transcript.find((row) => row.kind === "OrphanedToolCall");
  assert.ok(orphan);
  assert.ok(Number.isInteger(orphan.seq) && orphan.seq < 0, `seq ${orphan.seq}`);
  assert.strictEqual(before(orphan), 4);
});
