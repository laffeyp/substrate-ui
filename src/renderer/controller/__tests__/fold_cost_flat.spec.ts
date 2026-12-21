// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 723: a frame's fold costs the same at any record size. The controller's arrays and maps
// grow in place and the snapshot carries a version for each, raised when that collection changes;
// the envelope queue keeps a read index and never `shift()`s.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { RunController } from "../run_controller";
import type { SubstrateClient } from "../../transport/substrate_client";

const globals = globalThis as Record<string, unknown>;
globals.requestAnimationFrame = () => 1;
globals.cancelAnimationFrame = () => undefined;

const client = {
  fetchJson: () => Promise.resolve({ ok: true, data: null }),
  streamRecord: () => () => undefined,
  streamRecordByPath: () => () => undefined,
} as unknown as SubstrateClient;

interface Handle {
  fold: {
    handleEnvelope(sessionId: string, env: unknown): void;
    frames: { envelopeQueue: unknown[]; queueHead: number };
  };
  drainBatch(): void;
}

type Env = { seq: number; kind: string; payload: Record<string, unknown>; t: number };

function turns(count: number, firstSeq = 0): Env[] {
  const out: Env[] = [];
  let seq = firstSeq;
  for (let i = 0; i < count; i++) {
    const callId = `c${firstSeq}_${i}`;
    out.push({
      seq: seq++,
      kind: EnvelopeKind.UserMessage,
      payload: { text: `message ${i}`, turn_index: i },
      t: seq,
    });
    out.push({
      seq: seq++,
      kind: EnvelopeKind.ToolCall,
      payload: { tool: "bash", call_id: callId, args: ["ls"] },
      t: seq,
    });
    out.push({
      seq: seq++,
      kind: EnvelopeKind.ToolProgress,
      payload: { call_id: callId, chunk: "line\n" },
      t: seq,
    });
    out.push({
      seq: seq++,
      kind: EnvelopeKind.ToolResult,
      payload: { tool: "bash", call_id: callId, ok: true, output: "line" },
      t: seq,
    });
    out.push({
      seq: seq++,
      kind: EnvelopeKind.ModelReply,
      payload: { text: `reply ${i}` },
      t: seq,
    });
  }
  return out;
}

function fold(ctl: RunController, envs: Env[]): void {
  const handle = ctl as unknown as Handle;
  const target = ctl.snapshot().envelopeCount + envs.length;
  for (const env of envs) handle.fold.handleEnvelope("s_test", env);
  while (ctl.snapshot().envelopeCount < target) handle.drainBatch();
}

void test("a batch appends to the same arrays and maps and raises each version that changed", () => {
  const ctl = new RunController(client);
  fold(ctl, turns(3));
  const first = ctl.snapshot();
  const { rawEnvelopes, transcript, progressByCallId, resultByCallId } = first;
  assert.ok(rawEnvelopes.length === 15 && transcript.length > 0);

  fold(ctl, turns(3, 100));
  const next = ctl.snapshot();
  assert.notStrictEqual(
    next,
    first,
    "the snapshot object is new, so a reader of the object redraws",
  );
  assert.strictEqual(next.rawEnvelopes, rawEnvelopes, "rawEnvelopes is not copied per frame");
  assert.strictEqual(next.transcript, transcript, "transcript is not copied per frame");
  assert.strictEqual(
    next.progressByCallId,
    progressByCallId,
    "progressByCallId is not copied per frame",
  );
  assert.strictEqual(next.resultByCallId, resultByCallId, "resultByCallId is not copied per frame");
  assert.strictEqual(next.rawEnvelopes.length, 30);
  assert.ok(next.envelopesVersion > first.envelopesVersion);
  assert.ok(next.transcriptVersion > first.transcriptVersion);
  assert.ok(next.progressVersion > first.progressVersion);
  assert.ok(next.resultsVersion > first.resultsVersion);
});

void test("a batch that changes one collection leaves the other versions alone", () => {
  const ctl = new RunController(client);
  fold(ctl, turns(1));
  const before = ctl.snapshot();
  fold(ctl, [
    {
      seq: 500,
      kind: EnvelopeKind.ToolProgress,
      payload: { call_id: "orphan", chunk: "x\n" },
      t: 1,
    },
  ]);
  const after = ctl.snapshot();
  assert.ok(after.envelopesVersion > before.envelopesVersion);
  assert.ok(after.progressVersion > before.progressVersion);
  assert.strictEqual(after.transcriptVersion, before.transcriptVersion);
  assert.strictEqual(after.resultsVersion, before.resultsVersion);
});

void test("an empty drain raises no version", () => {
  const ctl = new RunController(client);
  fold(ctl, turns(1));
  const before = ctl.snapshot();
  (ctl as unknown as Handle).drainBatch();
  const after = ctl.snapshot();
  assert.strictEqual(after.envelopesVersion, before.envelopesVersion);
  assert.strictEqual(after.transcriptVersion, before.transcriptVersion);
  assert.strictEqual(after.progressVersion, before.progressVersion);
  assert.strictEqual(after.resultsVersion, before.resultsVersion);
});

void test("a patch that replaces the transcript raises its version", async () => {
  const ctl = new RunController(client);
  fold(ctl, turns(2));
  const before = ctl.snapshot();
  await ctl.commands.submitLine("/clear");
  const after = ctl.snapshot();
  assert.strictEqual(after.transcript.length, 0);
  assert.notStrictEqual(after.transcript, before.transcript);
  assert.ok(after.transcriptVersion > before.transcriptVersion);
});

void test("two controllers never share an empty snapshot's collections", () => {
  const a = new RunController(client);
  const b = new RunController(client);
  fold(a, turns(1));
  assert.strictEqual(b.snapshot().rawEnvelopes.length, 0);
  assert.strictEqual(b.snapshot().transcript.length, 0);
});

void test("a replayed message is an append: the transcript is not copied for it", () => {
  const ctl = new RunController(client);
  fold(ctl, turns(1));
  const transcript = ctl.snapshot().transcript;
  fold(ctl, turns(40, 1000));
  assert.strictEqual(ctl.snapshot().transcript, transcript);
  const messages = transcript.filter((r) => r.kind === EnvelopeKind.UserMessage);
  assert.strictEqual(messages.length, 41);
  assert.deepStrictEqual(messages.map((r) => r.text).slice(0, 3), [
    "message 0",
    "message 0",
    "message 1",
  ]);
});

void test("a replayed message with no echo waiting walks no row of the transcript", () => {
  const controller = new RunController(client);
  fold(controller, turns(1));
  const transcript = controller.snapshot().transcript;
  let walks = 0;
  const walk = transcript[Symbol.iterator].bind(transcript);
  Object.defineProperty(transcript, Symbol.iterator, {
    value: () => {
      walks += 1;
      return walk();
    },
  });
  fold(controller, turns(40, 1000));
  assert.strictEqual(controller.snapshot().transcript, transcript);
  assert.strictEqual(walks, 0);
});

void test("the envelope queue is read by index: order kept, no shift, compaction copies at most one element per take", () => {
  const ctl = new RunController(client);
  const handle = ctl as unknown as Handle;
  const queue = handle.fold.frames.envelopeQueue;
  let moved = 0;
  const original = queue.splice.bind(queue);
  (queue as unknown as { splice: unknown }).splice = (start: number, deleteCount: number) => {
    moved += queue.length - deleteCount;
    return original(start, deleteCount);
  };
  let shifts = 0;
  (queue as unknown as { shift: unknown }).shift = () => {
    shifts += 1;
    return undefined;
  };

  const envs = turns(8000);
  fold(ctl, envs);
  assert.strictEqual(shifts, 0, "the drain never shifts");
  assert.ok(moved > 0, "the queue compacted");
  assert.ok(moved <= envs.length, `compaction moved ${moved} elements for ${envs.length} takes`);
  const seqs = ctl.snapshot().rawEnvelopes.map((e) => e.seq);
  assert.strictEqual(seqs.length, envs.length);
  for (let i = 0; i < seqs.length; i++) assert.strictEqual(seqs[i], envs[i].seq);
  assert.strictEqual(handle.fold.frames.queueHead, 0);
  assert.strictEqual(handle.fold.frames.envelopeQueue.length, 0);
});
