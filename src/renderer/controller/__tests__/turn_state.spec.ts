// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// UI sprint 101 — turn state the activity strip and the tool cards read.
//
// 2026-10-02, session s_74df6e70…, turn 28: the turn request failed after 600 s, a red
// "turn refused" row appeared, and the strip kept pulsing "turn 28 · Ns" with a clock that
// never stopped. The strip called a turn live whenever no Park followed its UserMessage. The
// same turn's bash card showed an earlier turn's result: call ids restart at c0 every turn
// and the transcript paired results by bare call id.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope, SubstrateClient } from "..";

const T0 = 1_790_000_000;

function controller(): RunController {
  const client = {
    fetchJson: async () => ({
      ok: false,
      status: 500,
      failureClass: "http_error",
      detail: "TimeoutError",
    }),
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  return new RunController(client);
}

function feed(c: RunController, env: Partial<RecordEnvelope>): void {
  (
    c as unknown as { fold: { handleEnvelope(sid: string, e: RecordEnvelope): void } }
  ).fold.handleEnvelope("s", env as RecordEnvelope);
}

test("tool calls that reuse a call id across turns keep their own result and progress", () => {
  const c = controller();
  feed(c, {
    seq: 10,
    t: T0,
    kind: EnvelopeKind.ToolCall,
    payload: { call_id: "c5", tool: "bash", args: ["aws ecr"], step: 5 },
  });
  feed(c, {
    seq: 11,
    t: T0,
    kind: EnvelopeKind.ToolResult,
    payload: { call_id: "c5", tool: "bash", ok: true, output: "OLD", step: 5 },
  });
  feed(c, {
    seq: 50,
    t: T0,
    kind: EnvelopeKind.ToolCall,
    payload: { call_id: "c5", tool: "bash", args: ["node server.js &"], step: 5 },
  });
  feed(c, {
    seq: 51,
    t: T0,
    kind: EnvelopeKind.ToolProgress,
    payload: { call_id: "c5", chunk: "NEW\n", eof: false },
  });
  const rows = c.snapshot().transcript.filter((r) => r.callId === "c5");
  const keys = rows.map((r) => r.callKey);
  assert.deepStrictEqual(
    keys,
    ["c5@10", "c5@10", "c5@50"],
    "each call has its own key; the result joins its call",
  );
  assert.deepStrictEqual(c.snapshot().progressByCallId, {
    "c5@50": { text: "NEW\n", eof: false, droppedLines: 0 },
  });
});

test("a failed turn request records the failure on the snapshot", async () => {
  const c = controller();
  (c as unknown as { snap: { sessionId: string } }).snap.sessionId = "s";
  await c.input.sendTurn("go");
  const f = c.snapshot().turnFailure;
  assert.ok(f, "turnFailure set");
  assert.match(f.detail, /TimeoutError/);
});

test("a replayed envelope (stream reconnect) does not append its row again", () => {
  const c = controller();
  const env = {
    seq: 7,
    t: T0,
    kind: EnvelopeKind.UserMessage,
    payload: { text: "hello", turn_index: 0 },
  };
  feed(c, env);
  feed(c, env);
  const rows = c.snapshot().transcript.filter((r) => r.seq === 7);
  assert.strictEqual(rows.length, 1, `rows for seq 7: ${rows.length}`);
});

test("a background task that ended shows as a row", () => {
  const c = controller();
  feed(c, {
    seq: 30,
    t: T0,
    kind: EnvelopeKind.BackgroundTaskEnded,
    payload: { task_id: "bg_1234abcd", command: "npm run build", status: "exited", exit: 0 },
  });
  const row = c.snapshot().transcript.find((r) => r.seq === 30);
  assert.ok(row, "no row for BackgroundTaskEnded");
  assert.strictEqual(row.text, "task bg_1234abcd exited 0 · npm run build");
});

test("background tasks: refresh fills the snapshot; stop posts and refreshes", async () => {
  const calls: { path: string; method: string }[] = [];
  let status = "running";
  const client = {
    fetchJson: async (path: string, opts: { method?: string } = {}) => {
      calls.push({ path, method: opts.method ?? "GET" });
      if (path.endsWith("/stop")) {
        status = "stopped";
        return { ok: true, data: {} };
      }
      return {
        ok: true,
        data: {
          tasks: [
            {
              task_id: "bg_1",
              command: "npm run dev",
              status,
              exit: null,
              runtime_s: 61,
              stopped_because: null,
            },
          ],
        },
      };
    },
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const c = new RunController(client);
  (c as unknown as { snap: { sessionId: string } }).snap.sessionId = "s_1";
  await c.listing.refreshTasks();
  assert.strictEqual(c.snapshot().backgroundTasks[0].status, "running");
  await c.listing.stopTask("bg_1");
  assert.ok(
    calls.some((x) => x.path === "/api/session/s_1/tasks/bg_1/stop" && x.method === "POST"),
  );
  assert.strictEqual(c.snapshot().backgroundTasks[0].status, "stopped");
});
