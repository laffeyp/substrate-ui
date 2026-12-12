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
import { liveActivity } from "../activity";
import { RunController } from "../../controller/run_controller";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope, SubstrateClient } from "../../controller";

const T0 = 1_790_000_000;

function um(seq: number, t: number, turn: number) {
  return { seq, t, kind: EnvelopeKind.UserMessage, payload: { turn_index: turn, text: "hi" } };
}

function snap(envs: unknown[], turnFailure: { detail: string; atT: number } | null = null) {
  let lastUserMessage: unknown = null;
  let lastTurnEnd: unknown = null;
  let turnToolCount = 0;
  let turnLiveToolName = "";
  const outstanding = new Set<string>();
  for (const e of envs) {
    const env = e as RecordEnvelope;
    if (env.kind === EnvelopeKind.UserMessage) {
      lastUserMessage = env;
      turnToolCount = 0;
      turnLiveToolName = "";
      outstanding.clear();
      lastTurnEnd = null;
    } else if (
      env.kind === EnvelopeKind.Park ||
      env.kind === EnvelopeKind.Returned ||
      env.kind === EnvelopeKind.SessionEnded
    ) {
      lastTurnEnd = env;
    } else if (env.kind === EnvelopeKind.ToolCall || env.kind === EnvelopeKind.HarnessToolCall) {
      turnToolCount++;
      const cid = String(env.payload?.call_id ?? "");
      outstanding.add(cid);
      turnLiveToolName = String((env.payload as any)?.tool ?? "");
    } else if (
      env.kind === EnvelopeKind.ToolResult ||
      env.kind === EnvelopeKind.HarnessToolResult
    ) {
      const cid = String(env.payload?.call_id ?? "");
      outstanding.delete(cid);
      if (outstanding.size > 0) {
        turnLiveToolName = [...outstanding].pop()!;
      } else {
        turnLiveToolName = "";
      }
    }
  }
  return {
    rawEnvelopes: envs,
    turnFailure,
    lastUserMessage,
    lastTurnEnd,
    turnToolCount,
    turnLiveToolName,
  };
}

test("a turn with no Park and no known failure is live and pulses", () => {
  const a = liveActivity(snap([um(1, T0, 28)]));
  assert.ok(a);
  assert.strictEqual(a.kind, "live");
  assert.strictEqual(a.pulseOn, true);
});

test("a failed turn stops pulsing and says how it ended", () => {
  const envs = [
    um(1, T0, 28),
    { seq: 2, t: T0 + 150, kind: EnvelopeKind.ToolCall, payload: { call_id: "c5", tool: "bash" } },
  ];
  const a = liveActivity(snap(envs, { detail: "TimeoutError: exceeded 600.0s", atT: T0 + 600 }));
  assert.ok(a);
  assert.strictEqual(a.kind, "failed");
  assert.strictEqual(a.pulseOn, false);
  assert.match(a.restText, /^10m00s · 1 tool · ended: TimeoutError: exceeded 600\.0s$/);
});

test("a turn sent after the failure is live again", () => {
  const a = liveActivity(
    snap([um(1, T0, 28), um(9, T0 + 700, 29)], { detail: "x", atT: T0 + 600 }),
  );
  assert.ok(a);
  assert.strictEqual(a.kind, "live");
});

test("a parked turn is a recap regardless of an old failure", () => {
  const envs = [
    um(1, T0, 3),
    { seq: 2, t: T0 + 4, kind: EnvelopeKind.Park, payload: { reason: "final_answer" } },
  ];
  const a = liveActivity(snap(envs, { detail: "x", atT: T0 + 9 }));
  assert.ok(a);
  assert.strictEqual(a.kind, "recap");
});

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
  (c as unknown as { handleEnvelope(sid: string, e: RecordEnvelope): void }).handleEnvelope(
    "s",
    env as RecordEnvelope,
  );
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
  await c.sendTurn("go");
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
  await c.refreshTasks();
  assert.strictEqual(c.snapshot().backgroundTasks[0].status, "running");
  await c.stopTask("bg_1");
  assert.ok(
    calls.some((x) => x.path === "/api/session/s_1/tasks/bg_1/stop" && x.method === "POST"),
  );
  assert.strictEqual(c.snapshot().backgroundTasks[0].status, "stopped");
});

test("a turn that ended with Returned is over: no pulse, no ticking clock", () => {
  // Kernel K259: turns end with Returned. Reading only Park left every turn since looking live.
  const envs = [
    um(17, T0, 0),
    {
      seq: 22,
      t: T0 + 1.38,
      kind: EnvelopeKind.ModelReply,
      payload: { stop_reason: "end_turn", text: "hi" },
    },
    {
      seq: 26,
      t: T0 + 1.38,
      kind: EnvelopeKind.Returned,
      payload: { reason: "replied", turn_index: 0 },
    },
  ];
  const a = liveActivity(snap(envs));
  assert.ok(a);
  assert.strictEqual(a.kind, "recap");
  assert.strictEqual(a.pulseOn, false);
  assert.strictEqual(a.turnWord, "turn 0");
  assert.strictEqual(a.restText, "1.38s · no tools · returned (replied)");
});

test("an interrupted session says a message continues it (sprint 522)", async () => {
  // The app was killed during turn 44: the record ends with its UserMessage, the boot scan marks
  // the session interrupted, and the next message resumes it.
  const client = {
    fetchJson: async () => ({
      ok: true,
      data: { session_id: "s_int", status: "interrupted", driver: "claude", next_turn_index: 45 },
    }),
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const c = new RunController(client);
  await c.attachExisting("s_int");
  const f = c.snapshot().turnFailure;
  assert.ok(f, "turnFailure set");
  const a = liveActivity(snap([um(1, f.atT - 9, 44)], f));
  assert.ok(a);
  assert.strictEqual(a.kind, "failed");
  assert.match(
    a.restText,
    /· ended: the app stopped during this turn; a message continues the session$/,
  );
});
