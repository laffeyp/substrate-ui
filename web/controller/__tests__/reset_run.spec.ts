// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a pane puts back when it opens a session, attaches a record by path, attaches another
// session, or is refused and returns to the one it held. One reset serves all four; each field it
// clears, and each it leaves, is named here.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import type { FetchResult, SubstrateClient } from "../../transport/substrate_client";
import type { PaneView } from "../pane_view";
import type { RunRow } from "../run_record/run_record_types";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { PaneDrawnConnection, RecordOpenedHow } from "../../vocabulary/signals.gen";

const found = (data: unknown): FetchResult<unknown> => ({ ok: true, data });
const refused = {
  ok: false,
  detail: "no such session",
  failureClass: "not_found",
} as unknown as FetchResult<unknown>;

function paneController(reply: (path: string, method?: string) => FetchResult<unknown>) {
  const streams: { sessionId: string; since: number }[] = [];
  const client = {
    fetchJson: (path: string, opts?: { method?: string }): Promise<FetchResult<unknown>> =>
      Promise.resolve(reply(path, opts?.method)),
    streamRecord: (sessionId: string, since: number) => {
      streams.push({ sessionId, since });
      return () => undefined;
    },
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const controller = new RunController(client);
  controller.paneId = 1;
  return { controller, streams };
}

const row = (seq: number, kind: string = EnvelopeKind.UserMessage) => ({
  seq,
  kind,
  role: "user" as const,
  text: "old",
});

/** A pane that shows a session whose every resettable field holds something. */
function dirty(controller: RunController): void {
  const envelope = { seq: 1, kind: EnvelopeKind.UserMessage, payload: {} };
  (controller as unknown as { patch(delta: Partial<PaneView>): void }).patch({
    sessionId: "s_first",
    sessionName: "first",
    driver: "d1",
    turnIndex: 4,
    transcript: [row(1), row(-1, "AuthPrompt")],
    rawEnvelopes: [envelope],
    progressByCallId: { c0: { text: "x", eof: false, droppedLines: 0 } },
    resultByCallId: { c0: row(2) },
    envelopeCount: 3,
    writeCount: 2,
    lastUserMessage: envelope,
    lastTurnEnd: envelope,
    turnToolCount: 2,
    turnLiveToolName: "bash",
    parkReason: "replied",
    turnFailure: { detail: "late", atT: 1 },
    backgroundTasks: [{ task_id: "t_1" } as never],
    runs: [{ run_id: "r_1" } as RunRow],
    viewOnly: "view only",
    language: { last_seq: 9 } as never,
    languageOff: true,
    languageEnabled: false,
    languageClearedSeq: 5,
    languageOpenTick: 3,
    think: true,
    reasoningEffort: "high",
    endedReason: "user_end",
  });
}

const cleared = (view: PaneView): void => {
  assert.deepStrictEqual(view.rawEnvelopes, []);
  assert.deepStrictEqual(view.progressByCallId, {});
  assert.deepStrictEqual(view.resultByCallId, {});
  assert.strictEqual(view.envelopeCount, 0);
  assert.strictEqual(view.writeCount, 0);
  assert.strictEqual(view.lastUserMessage, null);
  assert.strictEqual(view.lastTurnEnd, null);
  assert.strictEqual(view.turnToolCount, 0);
  assert.strictEqual(view.turnLiveToolName, "");
  assert.strictEqual(view.parkReason, null);
  assert.deepStrictEqual(view.backgroundTasks, []);
  assert.deepStrictEqual(view.runs, []);
  assert.strictEqual(view.viewOnly, null);
  assert.strictEqual(view.language, null);
  assert.strictEqual(view.languageOff, false);
  assert.strictEqual(view.languageClearedSeq, -1);
  assert.strictEqual(view.languageOpenTick, 0);
  assert.strictEqual(view.endedReason, null);
};

void test("opening a session clears the record's fields and keeps the sign-in cards", async () => {
  const { controller } = paneController((path, method) =>
    method === "POST" && path === "/api/session"
      ? found({ session_id: "s_new", name: "fresh", bundle: "b" })
      : found({}),
  );
  dirty(controller);
  (controller as unknown as { patch(delta: Partial<PaneView>): void }).patch({ sessionId: null });
  const before = controller.snapshot();
  await controller.openSession({ driver: "d1" });
  const view = controller.snapshot();
  cleared(view);
  assert.deepStrictEqual(
    view.transcript.map((entry) => entry.kind),
    ["AuthPrompt"],
  );
  assert.strictEqual(view.sessionId, "s_new");
  assert.strictEqual(view.sessionName, "fresh");
  assert.strictEqual(view.turnIndex, 0);
  assert.strictEqual(view.turnFailure, null);
  assert.strictEqual(view.languageEnabled, true);
  assert.strictEqual(view.think, null);
  assert.strictEqual(view.reasoningEffort, null);
  assert.ok(view.transcriptVersion > before.transcriptVersion);
  assert.ok(view.envelopesVersion > before.envelopesVersion);
  assert.ok(view.progressVersion > before.progressVersion);
  assert.ok(view.resultsVersion > before.resultsVersion);
  controller.disconnect();
});

void test("attaching a record by path clears the record's fields and binds no session", async () => {
  const { controller } = paneController(() => found({}));
  dirty(controller);
  await controller.attachRecordRoot("/runs/r_1", RecordOpenedHow.OPEN_RECORD);
  const view = controller.snapshot();
  cleared(view);
  assert.deepStrictEqual(view.transcript, []);
  assert.strictEqual(view.sessionId, null);
  assert.strictEqual(view.sessionName, "/runs/r_1");
  assert.strictEqual(view.turnIndex, 0);
  assert.strictEqual(view.turnFailure, null);
  assert.strictEqual(view.languageEnabled, true);
  assert.strictEqual(view.think, null);
  assert.strictEqual(view.reasoningEffort, null);
  assert.strictEqual(view.connection, PaneDrawnConnection.CONNECTING);
  assert.strictEqual(view.driver, "d1");
  controller.disconnect();
});

void test("attaching another session takes the manifest's turn, thinking and language", async () => {
  const { controller } = paneController((path) =>
    path === "/api/session/s_second"
      ? found({
          session_id: "s_second",
          status: "interrupted",
          next_turn_index: 7,
          language: false,
          driver_params: { think: true },
        })
      : found({}),
  );
  dirty(controller);
  await controller.attachExisting("s_second");
  const view = controller.snapshot();
  cleared(view);
  assert.deepStrictEqual(view.transcript, []);
  assert.strictEqual(view.sessionId, "s_second");
  assert.strictEqual(view.turnIndex, 7);
  assert.match(view.turnFailure?.detail ?? "", /the app stopped during this turn/);
  assert.strictEqual(view.languageEnabled, false);
  assert.strictEqual(view.think, true);
  assert.strictEqual(view.reasoningEffort, null);
  controller.disconnect();
});

void test("a refused attach redraws the held session and keeps what the record did not draw", async () => {
  const { controller, streams } = paneController((path) =>
    path === "/api/session/s_gone" ? refused : found({ session_id: "s_first", status: "parked" }),
  );
  dirty(controller);
  await controller.attachExisting("s_gone");
  const view = controller.snapshot();
  assert.deepStrictEqual(view.transcript, []);
  assert.deepStrictEqual(view.rawEnvelopes, []);
  assert.strictEqual(view.envelopeCount, 0);
  assert.strictEqual(view.lastUserMessage, null);
  assert.strictEqual(view.sessionId, "s_first");
  assert.strictEqual(view.turnIndex, 4);
  assert.strictEqual(view.parkReason, "replied");
  assert.strictEqual(view.endedReason, "user_end");
  assert.deepStrictEqual(view.turnFailure, { detail: "late", atT: 1 });
  assert.strictEqual(view.viewOnly, "view only");
  assert.strictEqual(view.think, true);
  assert.strictEqual(view.runs.length, 1);
  assert.strictEqual(view.backgroundTasks.length, 1);
  assert.strictEqual(view.languageEnabled, false);
  assert.deepStrictEqual(streams, [{ sessionId: "s_first", since: -1 }]);
  controller.disconnect();
});

void test("two controllers never share a collection their first view holds", () => {
  const first = paneController(() => found({})).controller;
  const second = paneController(() => found({})).controller;
  first.snapshot().transcript.push(row(1));
  first.snapshot().rawEnvelopes.push({ seq: 1, kind: EnvelopeKind.UserMessage, payload: {} });
  first.snapshot().progressByCallId.c0 = { text: "x", eof: false, droppedLines: 0 };
  first.snapshot().resultByCallId.c0 = row(2);
  assert.strictEqual(second.snapshot().transcript.length, 0);
  assert.strictEqual(second.snapshot().rawEnvelopes.length, 0);
  assert.deepStrictEqual(second.snapshot().progressByCallId, {});
  assert.deepStrictEqual(second.snapshot().resultByCallId, {});
});
