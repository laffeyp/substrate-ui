// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Each of these fields has one writer: the turn the person sends next and a turn's failure belong
// to Input, the turn the record has reached, the park reason and the ended reason to RecordView,
// the connection to Follower, a bound session's model and bundle to ManifestEdit, and the View's
// turnIndex is derived by the store's patch, never written by a part. The spec spies on the
// store's patch and names the file of each caller.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import type { FetchOpts, FetchResult, StreamHandlers } from "../../transport/substrate_client";
import type { SubstrateClient } from "../../transport/substrate_client";
import type { PaneView } from "../pane_view";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";

const found = (data: unknown): FetchResult<unknown> => ({ ok: true, data });
const refused = {
  ok: false,
  detail: "the turn was refused",
  failureClass: "client_error",
} as unknown as FetchResult<unknown>;

const read = (view: PaneView, field: string): unknown =>
  (view as unknown as Record<string, unknown>)[field];

function callerOfPatch(): string {
  const frames = (new Error().stack ?? "").split("\n").slice(1);
  const outside = frames.find((frame) => !frame.includes("one_writer.spec"));
  const path = /\(?([^()\s]+\.ts):\d+:\d+\)?$/.exec(outside ?? "");
  return path ? (path[1].split("/").pop() ?? "") : "";
}

function observed() {
  let refuseTurns = false;
  let handlers: StreamHandlers | null = null;
  const client = {
    fetchJson: (path: string, opts?: FetchOpts): Promise<FetchResult<unknown>> => {
      if (opts?.method === "POST" && path.endsWith("/turn"))
        return Promise.resolve(refuseTurns ? refused : found({}));
      const manifest = /^\/api\/session\/([^/]+)$/.exec(path);
      if (manifest)
        return Promise.resolve(
          found({
            session_id: manifest[1],
            driver: "model-one",
            bundle: "bundle-one",
            next_turn_index: manifest[1] === "s_stopped" ? 3 : 0,
            status: manifest[1] === "s_stopped" ? "interrupted" : "running",
          }),
        );
      return Promise.resolve(found({}));
    },
    streamRecord: (_sessionId: string, _since: number, next: StreamHandlers) => {
      handlers = next;
      return () => undefined;
    },
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const controller = new RunController(client);
  controller.paneId = 1;
  const writers = new Map<string, Set<string>>();
  const writes: { field: string; caller: string; value: unknown }[] = [];
  const patch = controller.patch.bind(controller);
  controller.patch = (delta: Partial<PaneView>) => {
    const caller = callerOfPatch();
    for (const [field, value] of Object.entries(delta)) {
      const files = writers.get(field) ?? new Set<string>();
      files.add(caller);
      writers.set(field, files);
      writes.push({ field, caller, value });
    }
    patch(delta);
  };
  return {
    controller,
    writers,
    writes,
    refuseTurns: (refuse: boolean) => {
      refuseTurns = refuse;
    },
    feed: (seq: number, kind: string, payload: Record<string, unknown>) =>
      handlers?.onEnvelope({ seq, kind, payload, t: seq }),
  };
}

const owners: Record<string, string> = {
  nextTurnIndex: "input.ts",
  turnFailure: "input.ts",
  recordTurnIndex: "record_view.ts",
  parkReason: "record_view.ts",
  endedReason: "record_view.ts",
};

const soleOwners: Record<string, string> = {
  connection: "record_follower.ts",
  driver: "manifest_edit.ts",
  bundleSlug: "manifest_edit.ts",
};

void test("each field is written by its owner, and run_controller.ts only joins the parts' reset values", async () => {
  const { controller, writers, refuseTurns, feed } = observed();
  await controller.attach.attachExisting("s_1");
  await controller.input.sendTurn("hello");
  feed(0, EnvelopeKind.SessionStarted, { driver_model: "model-two", bundle: "bundle-two" });
  feed(1, EnvelopeKind.UserMessage, { text: "hello", turn_index: 0 });
  feed(2, EnvelopeKind.Returned, { reason: "replied" });
  feed(3, EnvelopeKind.SessionEnded, { reason: "user_end" });
  await controller.input.sendTurn("again");
  refuseTurns(true);
  await controller.input.sendTurn("refused");
  await controller.attach.attachExisting("s_2");
  for (const [field, owner] of Object.entries(owners)) {
    const files = [...(writers.get(field) ?? [])].sort();
    assert.ok(
      files.includes(owner),
      `${field}: ${owner} writes it; written by ${files.join(", ")}`,
    );
    assert.deepStrictEqual(
      files.filter((file) => file !== owner && file !== "run_controller.ts"),
      [],
      `${field}: written by ${files.join(", ")}`,
    );
  }
  for (const [field, owner] of Object.entries(soleOwners)) {
    assert.deepStrictEqual(
      [...(writers.get(field) ?? [])].sort(),
      [owner],
      `${field}: written by ${[...(writers.get(field) ?? [])].join(", ")}`,
    );
  }
  assert.strictEqual(writers.has("turnIndex"), false);
});

void test("an attach to a session that stopped hands its turn failure and its next turn to their owners", async () => {
  const { controller, writes } = observed();
  await controller.attach.attachExisting("s_stopped");
  const callers = (field: string, keep: (value: unknown) => boolean) => [
    ...new Set(
      writes
        .filter((entry) => entry.field === field && keep(entry.value))
        .map((entry) => entry.caller),
    ),
  ];
  assert.deepStrictEqual(
    callers("turnFailure", (value) => value !== null),
    ["input.ts"],
  );
  assert.deepStrictEqual(
    callers("recordTurnIndex", (value) => value === 3),
    ["record_view.ts"],
  );
  assert.strictEqual(controller.snapshot().turnIndex, 3);
});

void test("ending a session resets the two counts turnIndex comes from", async () => {
  const { controller, writes, feed } = observed();
  await controller.attach.attachExisting("s_stopped");
  const ending = controller.attach.endSession("user_end");
  feed(9, EnvelopeKind.SessionEnded, { reason: "user_end" });
  await ending;
  const view = controller.snapshot();
  assert.strictEqual(read(view, "nextTurnIndex"), 0);
  assert.strictEqual(read(view, "recordTurnIndex"), 0);
  assert.strictEqual(view.turnIndex, 0);
  assert.strictEqual(
    writes.some((entry) => entry.field === "turnIndex"),
    false,
  );
});

void test("turnIndex is the larger of the turn the person sends next and the turn the record has reached", async () => {
  const { controller, feed } = observed();
  await controller.attach.attachExisting("s_1");
  await controller.input.sendTurn("one");
  const afterSend = controller.snapshot();
  assert.strictEqual(read(afterSend, "nextTurnIndex"), 1);
  assert.strictEqual(read(afterSend, "recordTurnIndex"), 0);
  assert.strictEqual(afterSend.turnIndex, 1);
  feed(1, EnvelopeKind.UserMessage, { text: "one", turn_index: 0 });
  feed(2, EnvelopeKind.UserMessage, { text: "queued by someone else", turn_index: 1 });
  const afterRecord = controller.snapshot();
  assert.strictEqual(read(afterRecord, "recordTurnIndex"), 2);
  assert.strictEqual(afterRecord.turnIndex, 2);
});
