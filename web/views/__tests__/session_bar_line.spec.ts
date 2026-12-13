// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// UI sprint 135: a harness driver's own tool calls count in the session bar's turn line. Before,
// only Substrate's ToolCall counted, so a claude, codex or cursor-agent turn read "no tools".
// Sprint 530: the activity strip reads from indexed snapshot fields, not rawEnvelopes.
//
// The bar line's settings tail (web/views/session_bar_line.ts, UI sprint 172).
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { liveActivity, settingsTail } from "../session_bar_line";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import {
  RunController,
  type LanguageView,
  type RecordEnvelope,
  type SubstrateClient,
} from "../../controller";
import { formatClock } from "../event_time";

type Shift = LanguageView["shifts"][number];
const shift = (seq: number, measure: string, direction = "up", stream = "model"): Shift => ({
  seq,
  turn: seq / 10,
  stream,
  measure,
  direction,
  source_seq: seq - 1,
});
const view = (shifts: Shift[], changes: LanguageView["changes"] = []): LanguageView => ({
  lines: [],
  lanes: {},
  shifts,
  changes,
  last_seq: 500,
});
const base = {
  guidance: "high",
  length: "full",
  tone: "blunt",
  handoff: "eager",
  think: "auto",
  off: false,
  clearedSeq: -1,
};
const text = (segs: { text: string }[]) => segs.map((s) => s.text).join("");

test("each setting is named", () => {
  assert.strictEqual(
    text(settingsTail({ ...base, language: null })),
    " · guidance high · length full · tone blunt · handoff eager · think auto",
  );
});

test("a shift follows the setting its measure answers to", () => {
  const segs = settingsTail({
    ...base,
    language: view([shift(220, "words"), shift(290, "rate_hedges_hyland")]),
  });
  assert.strictEqual(
    text(segs),
    " · guidance high · length full words ↑ · tone blunt hedges ↑ · handoff eager · think auto",
  );
  const words = segs.find((s) => s.text === "words ↑")!;
  assert.ok(words.shift);
  assert.strictEqual(
    words.title,
    "words up, flagged at turn 22. Length is full; its text asks for more of this.",
  );
});

test("only the replies' shifts since the last setting change, and since /language clear", () => {
  const v = view(
    [shift(100, "words"), shift(220, "rate_hedges_hyland"), shift(230, "words", "up", "user")],
    [{ seq: 150, turn: 15, field: "length", old: "normal", new: "full" }],
  );
  assert.strictEqual(
    text(settingsTail({ ...base, language: v })),
    " · guidance high · length full · tone blunt hedges ↑ · handoff eager · think auto",
  );
  assert.strictEqual(
    text(settingsTail({ ...base, language: v, clearedSeq: 225 })),
    " · guidance high · length full · tone blunt · handoff eager · think auto",
  );
});

test("/language off hides them; more than two in a group collapse to a count", () => {
  const v = view([
    shift(10, "rate_hedges_hyland"),
    shift(20, "rate_contractions"),
    shift(30, "format_exclamations"),
  ]);
  assert.strictEqual(
    text(settingsTail({ ...base, language: v, off: true })),
    " · guidance high · length full · tone blunt · handoff eager · think auto",
  );
  assert.strictEqual(
    text(settingsTail({ ...base, language: v })),
    " · guidance high · length full · tone blunt 3 shifts · handoff eager · think auto",
  );
});

const t0 = Date.now() / 1000 - 5;
const harnessUserMessage = {
  seq: 10,
  kind: EnvelopeKind.UserMessage,
  t: t0,
  payload: { turn_index: 3 },
};

test("a live harness turn counts its calls and names the one still running", () => {
  const a = liveActivity({
    lastUserMessage: harnessUserMessage,
    lastTurnEnd: null,
    turnToolCount: 2,
    turnLiveToolName: "Read",
  });
  assert.strictEqual(a?.kind, "live");
  assert.match(a!.restText, /· 2 tools · Read ·/);
});

test("a finished harness turn's recap counts its calls", () => {
  const done = { seq: 20, kind: EnvelopeKind.Returned, t: t0 + 4, payload: { reason: "replied" } };
  const a = liveActivity({
    lastUserMessage: harnessUserMessage,
    lastTurnEnd: done,
    turnToolCount: 2,
    turnLiveToolName: "",
  });
  assert.strictEqual(a?.kind, "recap");
  assert.match(a!.restText, /· 2 tools ·/);
});

test("the scan runs once per snapshot; the clock moves only the seconds (F350)", () => {
  const snap = {
    lastUserMessage: harnessUserMessage,
    lastTurnEnd: null,
    turnToolCount: 1,
    turnLiveToolName: "Bash",
  };
  const a = liveActivity(snap, t0 + 7);
  const b = liveActivity(snap, t0 + 70);
  assert.ok(a!.restText.startsWith(`${formatClock(7)} · 1 tool · Bash`), a!.restText);
  assert.ok(b!.restText.startsWith(`${formatClock(70)} · 1 tool · Bash`), b!.restText);
});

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
