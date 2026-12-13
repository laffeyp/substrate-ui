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

void test("a harness turn's text segments interleave with its tool calls instead of folding into one row", () => {
  const ctl = new RunController(client);
  const feed = (seq: number, kind: string, payload: Record<string, unknown>) =>
    (ctl as unknown as Handle).fold.handleEnvelope("s_1", { seq, kind, payload, t: seq });
  const frag = (seq: number, chunk: string, offset: number, eof: boolean) =>
    feed(seq, EnvelopeKind.ModelReplyFragment, { chunk, offset, eof, turn_index: 0, step: 0 });
  const tool = (seq: number, callId: string) =>
    feed(seq, EnvelopeKind.HarnessToolCall, {
      tool: "Bash",
      call_id: callId,
      args: { cmd: "ls" },
      step: 0,
    });

  feed(1, EnvelopeKind.UserMessage, {
    text: "respond, tool, respond, tool, respond",
    turn_index: 0,
  });
  frag(2, "A", 0, false);
  frag(3, "", 1, true);
  tool(4, "c0");
  feed(5, EnvelopeKind.HarnessToolResult, { call_id: "c0", ok: true });
  frag(6, "B", 1, false);
  frag(7, "", 2, true);
  tool(8, "c1");
  feed(9, EnvelopeKind.HarnessToolResult, { call_id: "c1", ok: true });
  frag(10, "C", 2, false);
  frag(11, "", 3, true);
  feed(12, EnvelopeKind.ModelReply, {
    text: "C",
    stop_reason: "end_turn",
    usage: {},
    turn_index: 0,
    step: 0,
  });

  const rows = ctl.snapshot().transcript;
  const modelText = rows.filter((r) => r.role === "model").map((r) => r.text);
  assert.deepStrictEqual(
    modelText,
    ["A", "B", "C"],
    "three distinct model rows, one per segment, none overwritten",
  );
  const at = (text: string) => rows.findIndex((r) => r.role === "model" && r.text === text);
  const toolCalls = rows
    .filter((r) => r.role === "tool" && r.kind === EnvelopeKind.HarnessToolCall)
    .map((r) => rows.indexOf(r));
  assert.ok(
    at("A") < toolCalls[0] &&
      toolCalls[0] < at("B") &&
      at("B") < toolCalls[1] &&
      toolCalls[1] < at("C"),
    "each tool call sits between the segments that bracket it, in record order",
  );
});
