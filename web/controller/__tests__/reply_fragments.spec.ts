// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { RunController } from "../run_controller";
import type { SubstrateClient } from "../../transport/substrate_client";

const client = {
  fetchJson: () => Promise.resolve({ ok: true, data: null }),
  streamRecord: () => () => undefined,
  streamRecordByPath: () => () => undefined,
} as unknown as SubstrateClient;
type Handle = { fold: { handleEnvelope(sessionId: string, env: unknown): void } };

void test("reply fragments grow one row per turn:step and the terminal ModelReply reconciles it", () => {
  const ctl = new RunController(client);
  const feed = (seq: number, kind: string, payload: Record<string, unknown>) =>
    (ctl as unknown as Handle).fold.handleEnvelope("s_1", { seq, kind, payload, t: seq });
  const replyRows = () => ctl.snapshot().transcript.filter((r) => r.role === "model");
  const fragment = (seq: number, chunk: string, offset: number, eof: boolean) =>
    feed(seq, EnvelopeKind.ModelReplyFragment, { chunk, offset, eof, turn_index: 0, step: 0 });

  feed(1, EnvelopeKind.UserMessage, { text: "hello" });
  assert.strictEqual(replyRows().length, 0, "no reply row before a fragment arrives");

  fragment(2, "foo", 0, false);
  assert.deepStrictEqual(
    replyRows().map((r) => r.text),
    ["foo"],
    "first fragment opens the row",
  );
  assert.strictEqual(
    replyRows()[0].kind,
    EnvelopeKind.ModelReply,
    "the accumulated reply row is a ModelReply, not a fragment",
  );

  fragment(3, "bar", 3, true);
  assert.deepStrictEqual(
    replyRows().map((r) => r.text),
    ["foobar"],
    "second fragment grows the same row",
  );

  feed(4, EnvelopeKind.ModelReply, {
    text: "foobar",
    stop_reason: "end_turn",
    usage: {},
    turn_index: 0,
    step: 0,
  });
  assert.deepStrictEqual(
    replyRows().map((r) => r.text),
    ["foobar"],
    "terminal reply leaves exactly one row",
  );
  assert.strictEqual(ctl.snapshot().transcript.length, 2, "user row plus one reply row");
});

void test("the terminal ModelReply text replaces a stale accumulation, and an empty one removes the row", () => {
  const ctl = new RunController(client);
  const feed = (seq: number, kind: string, payload: Record<string, unknown>) =>
    (ctl as unknown as Handle).fold.handleEnvelope("s_1", { seq, kind, payload, t: seq });
  const replyRows = () => ctl.snapshot().transcript.filter((r) => r.role === "model");

  feed(1, EnvelopeKind.UserMessage, { text: "hello" });
  feed(2, EnvelopeKind.ModelReplyFragment, {
    chunk: "draft",
    offset: 0,
    eof: true,
    turn_index: 0,
    step: 0,
  });
  feed(3, EnvelopeKind.ModelReply, {
    text: "final",
    stop_reason: "end_turn",
    usage: {},
    turn_index: 0,
    step: 0,
  });
  assert.deepStrictEqual(
    replyRows().map((r) => r.text),
    ["final"],
    "the row reads ModelReply.text, not the accumulation",
  );

  feed(4, EnvelopeKind.ModelReplyFragment, {
    chunk: "thinking aloud",
    offset: 0,
    eof: true,
    turn_index: 0,
    step: 1,
  });
  feed(5, EnvelopeKind.ModelReply, {
    text: "",
    stop_reason: "tool_use",
    usage: {},
    turn_index: 0,
    step: 1,
  });
  assert.deepStrictEqual(
    replyRows().map((r) => r.text),
    ["final"],
    "an empty terminal text leaves no reply row for its step",
  );
});
