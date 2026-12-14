// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Recorded workspace changes through the controller's immediate and frame-batched streams.

import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { StreamHandlers, SubstrateClient } from "../../transport/substrate_client";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { RecordOpenedHow, Signal } from "../../vocabulary/signals.gen";
import type { RecordEnvelope } from "../record_view/record_types";
import { RunController } from "../run_controller";

function envelope(
  sequence: number,
  kind: RecordEnvelope["kind"],
  payload: Record<string, unknown>,
): RecordEnvelope {
  return { seq: sequence, kind, payload };
}

async function recording(context: TestContext, batching: boolean) {
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 0;
  const request = Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame");
  const cancel = Object.getOwnPropertyDescriptor(globalThis, "cancelAnimationFrame");
  if (batching) {
    globalThis.requestAnimationFrame = (callback) => {
      frames.set(++nextFrame, callback);
      return nextFrame;
    };
    globalThis.cancelAnimationFrame = (frame) => {
      frames.delete(frame);
    };
  } else {
    Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  }

  let stream: StreamHandlers | undefined;
  const client: SubstrateClient = {
    fetchJson: () => Promise.reject(new Error("record playback does not fetch JSON")),
    streamRecord: () => {
      throw new Error("record playback opens by path");
    },
    streamRecordByPath: (_path, _sequence, handlers) => {
      stream = handlers;
      handlers.onOpen?.();
      return () => {
        stream = undefined;
      };
    },
  };
  const controller = new RunController(client);
  controller.paneId = 1;
  context.after(() => {
    controller.disconnect();
    if (request) Object.defineProperty(globalThis, "requestAnimationFrame", request);
    else Reflect.deleteProperty(globalThis, "requestAnimationFrame");
    if (cancel) Object.defineProperty(globalThis, "cancelAnimationFrame", cancel);
    else Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
  });
  const attach = (path: string) => controller.attach.attachRecordRoot(path, RecordOpenedHow.RUN);
  await attach("/records/first");

  function fold(...envelopes: RecordEnvelope[]): void {
    assert.ok(stream);
    const before = controller.snapshot().envelopeCount;
    for (const entry of envelopes) stream.onEnvelope(entry);
    if (batching && envelopes.length) assert.equal(controller.snapshot().envelopeCount, before);
    for (const [frame, callback] of frames) {
      frames.delete(frame);
      callback(performance.now());
    }
  }

  return { controller, fold, attach, count: () => controller.snapshot().workspaceChangeCount };
}

for (const batching of [false, true]) {
  const mode = batching ? "frame batch" : "immediate stream";

  void test(`${mode}: harness Edit counts once and uses the existing fold signal`, async (context) => {
    const { controller, fold, count } = await recording(context, batching);
    const foldCounts: unknown[] = [];
    controller.onEvent(({ tag, payload }) => {
      if (tag === String(Signal.STREAM_BATCH_FOLDED)) foldCounts.push(payload.count);
    });
    const result = envelope(2, EnvelopeKind.HarnessToolResult, { call_id: "cli", ok: true });
    fold(envelope(1, EnvelopeKind.HarnessToolCall, { call_id: "cli", tool: "Edit" }));
    assert.equal(count(), 0);
    fold(result);
    assert.equal(count(), 1);
    fold(result);
    fold(envelope(3, EnvelopeKind.HarnessToolResult, { call_id: "cli", ok: true }));
    assert.equal(count(), 1);
    assert.deepEqual(foldCounts, [1, 1, 1]);
  });

  void test(`${mode}: reads and commands do not count`, async (context) => {
    const { fold, count } = await recording(context, batching);
    const tools = ["read_file", "grep", "bash"];
    for (const [index, tool] of tools.entries()) {
      fold(
        envelope(index * 2 + 1, EnvelopeKind.ToolCall, { call_id: tool, tool }),
        envelope(index * 2 + 2, EnvelopeKind.ToolResult, { call_id: tool, tool, ok: true }),
      );
      assert.equal(count(), 0, tool);
    }
  });

  void test(`${mode}: native edit and standalone FileWritten count`, async (context) => {
    const { fold, count } = await recording(context, batching);
    fold(
      envelope(1, EnvelopeKind.ToolCall, { call_id: "native", tool: "edit_file" }),
      envelope(2, EnvelopeKind.ToolResult, { call_id: "native", ok: false }),
    );
    assert.equal(count(), 1, "recorded editing attempt");
    fold(envelope(3, EnvelopeKind.FileWritten, { path: "file.txt" }));
    assert.equal(count(), 2);
  });

  void test(`${mode}: pairing requires a prior call with the same ID and family`, async (context) => {
    const { fold, count } = await recording(context, batching);
    fold(
      envelope(1, EnvelopeKind.ToolResult, { call_id: "missing", tool: "edit_file" }),
      envelope(4, EnvelopeKind.ToolCall, { call_id: "pending", tool: "edit_file" }),
      envelope(2, EnvelopeKind.ToolResult, { call_id: "pending" }),
      envelope(3, EnvelopeKind.HarnessToolResult, { call_id: "pending" }),
      envelope(5, EnvelopeKind.HarnessToolResult, { call_id: "pending" }),
      envelope(6, EnvelopeKind.ToolResult, { call_id: "other", tool: "edit_file" }),
    );
    assert.equal(count(), 0);
    fold(envelope(7, EnvelopeKind.ToolResult, { call_id: "pending", ok: true }));
    assert.equal(count(), 1, "mismatched results leave the call available for its result");
  });

  void test(`${mode}: the two tool families can have the same call ID in flight`, async (context) => {
    const { fold, count } = await recording(context, batching);
    fold(
      envelope(1, EnvelopeKind.ToolCall, { call_id: "shared", tool: "edit_file" }),
      envelope(2, EnvelopeKind.HarnessToolCall, { call_id: "shared", tool: "Read" }),
      envelope(3, EnvelopeKind.ToolResult, { call_id: "shared" }),
      envelope(4, EnvelopeKind.HarnessToolResult, { call_id: "shared" }),
    );
    assert.equal(count(), 1);
    fold(
      envelope(5, EnvelopeKind.HarnessToolCall, { call_id: "shared", tool: "Edit" }),
      envelope(6, EnvelopeKind.ToolCall, { call_id: "shared", tool: "read_file" }),
      envelope(7, EnvelopeKind.HarnessToolResult, { call_id: "shared" }),
      envelope(8, EnvelopeKind.ToolResult, { call_id: "shared" }),
    );
    assert.equal(count(), 2);
  });

  void test(`${mode}: later reuse replaces pending calls and rebinding clears them`, async (context) => {
    const { fold, count, attach } = await recording(context, batching);
    fold(
      envelope(1, EnvelopeKind.ToolCall, { call_id: "reused", tool: "edit_file" }),
      envelope(2, EnvelopeKind.ToolCall, { call_id: "reused", tool: "read_file" }),
      envelope(3, EnvelopeKind.ToolResult, { call_id: "reused" }),
    );
    assert.equal(count(), 0);
    fold(
      envelope(4, EnvelopeKind.ToolCall, { call_id: "reused", tool: "write_file" }),
      envelope(5, EnvelopeKind.ToolResult, { call_id: "reused" }),
      envelope(6, EnvelopeKind.HarnessToolCall, { call_id: "reused", tool: "Edit" }),
    );
    assert.equal(count(), 1);
    await attach("/records/second");
    assert.equal(count(), 0);
    fold(envelope(7, EnvelopeKind.HarnessToolResult, { call_id: "reused" }));
    assert.equal(count(), 0);
    fold(
      envelope(1, EnvelopeKind.ToolCall, { call_id: "reused", tool: "write_file" }),
      envelope(2, EnvelopeKind.ToolResult, { call_id: "reused" }),
    );
    assert.equal(count(), 1);
  });
}
