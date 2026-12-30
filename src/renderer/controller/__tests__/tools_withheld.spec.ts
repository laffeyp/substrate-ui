// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The pane's model and its note that a session has no tools follow the record: its latest word on
// each, at the session's start or at a change of model, is the one held.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import type { SubstrateClient } from "../../transport/substrate_client";
import type { RecordEnvelope } from "../record_view/record_types";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";

function pane() {
  const controller = new RunController({} as unknown as SubstrateClient);
  controller.paneId = 1;
  const fold = (
    controller as unknown as {
      fold: { handleEnvelope(s: string, e: RecordEnvelope): void; drainBatch(): void };
    }
  ).fold;
  (controller as unknown as { patch(d: object): void }).patch({ sessionId: "s_test" });
  let seq = 0;
  return (kind: string, payload: Record<string, unknown>) => {
    fold.handleEnvelope("s_test", { seq: ++seq, kind, payload });
    fold.drainBatch();
    return controller.snapshot();
  };
}

const changed = (field: string, tools_withheld: string) => ({
  field,
  old: "one",
  new: "two",
  tools_withheld,
});

void test("a change of model takes the new model's word on tools, and no other change does", () => {
  const record = pane();
  const held = (kind: string, payload: Record<string, unknown>) =>
    record(kind, payload).toolsWithheld;
  assert.strictEqual(held(EnvelopeKind.SessionStarted, { tools_withheld: "one" }), "one");
  assert.strictEqual(held(EnvelopeKind.SessionChanged, changed("length", "")), "one");
  assert.strictEqual(held(EnvelopeKind.SessionChanged, changed("driver", "")), null);
  assert.strictEqual(held(EnvelopeKind.SessionChanged, changed("driver", "two")), "two");
});

void test("a record read again names the model of its last change, and no other change does", () => {
  const record = pane();
  const named = (kind: string, payload: Record<string, unknown>) => record(kind, payload).driver;
  assert.strictEqual(named(EnvelopeKind.SessionStarted, { driver_model: "one" }), "one");
  assert.strictEqual(named(EnvelopeKind.SessionChanged, changed("length", "")), "one");
  assert.strictEqual(named(EnvelopeKind.SessionChanged, changed("driver", "")), "two");
});
