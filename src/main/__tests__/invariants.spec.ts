// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Cross-rule pane traces, planted violations, and the checker's recent records.

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../renderer/vocabulary/envelope_kinds.gen";
import { broken, picked, RECENT, srv, started, win, type Rec } from "./invariants_support";

test("a pane's normal run breaks no rule", () => {
  const c = started();
  assert.deepStrictEqual(
    broken(c, [
      ...picked(),
      win("TURN_SUBMITTED", { session_id: "s1", turn_index: 0, text_length: 5 }),
      win("TRANSCRIPT_SCROLLED", {
        pane_id: 1,
        at_bottom: true,
        following: true,
        pinned: false,
        cause: "content",
      }),
      win("TRANSCRIPT_SCROLLED", {
        pane_id: 1,
        at_bottom: false,
        following: false,
        pinned: false,
        cause: "user",
      }),
      win("TURN_SUBMITTED", { session_id: "s1", turn_index: 1, text_length: 3 }),
      win("SESSION_ENDED_LOCAL", { reason: "user" }),
      win("TURN_SUBMITTED", { session_id: "s1", turn_index: 2, text_length: 4 }),
      win("SESSION_ATTACH_STARTED", { session_id: "s1" }),
      win("PANE_CLOSED", { pane_id: 1, had_session: true }),
      win("PANE_OPENED", { pane_id: 1, cause: "split" }),
      win("SESSION_ATTACH_STARTED", { session_id: "s2" }),
      win("TURN_SUBMITTED", { session_id: "s2", turn_index: 0, text_length: 2 }),
    ]),
    [],
  );
});

test("a reload's attach before the pane opens, and the records page switching a pane's session, break no rule", () => {
  const c = started();
  assert.deepStrictEqual(
    broken(c, [
      win("SESSION_ATTACH_STARTED", { session_id: "r1" }),
      win("PANE_OPENED", { pane_id: 1, cause: "start" }),
      win("PANE_BOUND", { pane_id: 1, binding: "session", how: "restore", session_id: "r1" }),
      win("TRANSCRIPT_ROW_DRAWN", {
        pane_id: 1,
        session_id: "r1",
        seq: 4,
        kind: EnvelopeKind.ModelReply,
      }),
      win("TURN_SUBMITTED", { session_id: "r1", turn_index: 0, text_length: 5 }),
      win("SESSION_ATTACH_STARTED", { session_id: "r2" }),
      win("TRANSCRIPT_ROWS_SKIPPED", { count: 1, reasons: { hidden_kind: 1 }, last_seq: 0 }),
      win("TRANSCRIPT_ROW_DRAWN", {
        pane_id: 1,
        session_id: null,
        seq: 1,
        kind: EnvelopeKind.UserMessage,
      }),
      win("TURN_SUBMITTED", { session_id: "r2", turn_index: 0, text_length: 2 }),
    ]),
    [],
  );
});

test("a picker folder disarmed and re-armed, and an open refused after the bind, break no rule", () => {
  const c = started();
  assert.deepStrictEqual(
    broken(c, [
      win("PANE_OPENED", { pane_id: 2, cause: "split" }, 2),
      win(
        "PICKER_FOLDER_ARMED",
        { pane_id: 2, workspace: "/w", is_default: false, source: "row" },
        2,
      ),
      win("PICKER_FOLDER_DISARMED", { pane_id: 2, cause: "escape" }, 2),
      win(
        "PICKER_FOLDER_ARMED",
        { pane_id: 2, workspace: "/w", is_default: false, source: "row" },
        2,
      ),
      win("PICKER_LINE_ENTERED", { pane_id: 2, line: "tone", cause: "picked" }, 2),
      win("PICKER_COMMITTED", { pane_id: 2, workspace: "/w", is_default: false }, 2),
      win("PANE_BOUND", { pane_id: 2, binding: "session", how: "picker" }, 2),
      win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: "/w", bundle: null }, 2),
      srv("API_REFUSED", { area: "session", status: 400, cause: "_open_session:3050" }),
      win("SESSION_OPEN_REFUSED", { failure_class: "http_error", detail: "400" }, 2),
      win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: "/w", bundle: null }, 2),
      srv("SESSION_CREATED", {
        session_id: "s3",
        driver: "deterministic",
        workspace_shape: "workspace",
      }),
      win("SESSION_OPEN_ACKED", { session_id: "s3", name: null, driver: "deterministic" }, 2),
    ]),
    [],
  );
});

test("each planted violation breaks its rule once, with its state and the recent records", () => {
  const plants: [string, Rec[]][] = [
    [
      "S3",
      [
        win("PANE_OPENED", { pane_id: 3, cause: "split" }, 3),
        win("PICKER_LINE_ENTERED", { pane_id: 3, line: "guidance", cause: "picked" }, 3),
      ],
    ],
    [
      "S4",
      [
        win("PANE_OPENED", { pane_id: 4, cause: "split" }, 4),
        win(
          "PICKER_FOLDER_ARMED",
          { pane_id: 4, workspace: null, is_default: true, source: "row" },
          4,
        ),
        win("PICKER_LINE_ENTERED", { pane_id: 4, line: "guidance", cause: "picked" }, 4),
        win("PICKER_COMMITTED", { pane_id: 4, workspace: null, is_default: true }, 4),
      ],
    ],
    [
      "S4",
      [
        win("PANE_OPENED", { pane_id: 14, cause: "split" }, 14),
        win(
          "PICKER_FOLDER_ARMED",
          { pane_id: 14, workspace: null, is_default: true, source: "row" },
          14,
        ),
        win("PICKER_LINE_ENTERED", { pane_id: 14, line: "tone", cause: "picked" }, 14),
        win("PICKER_COMMITTED", { pane_id: 14, workspace: null, is_default: true }, 14),
        win(
          "PANE_BOUND",
          { pane_id: 14, binding: "session", how: "attach", session_id: "s14" },
          14,
        ),
      ],
    ],
    [
      "S4",
      [
        win("PANE_OPENED", { pane_id: 24, cause: "split" }, 24),
        win(
          "PICKER_FOLDER_ARMED",
          { pane_id: 24, workspace: null, is_default: true, source: "row" },
          24,
        ),
        win("PICKER_LINE_ENTERED", { pane_id: 24, line: "tone", cause: "picked" }, 24),
        win("PICKER_COMMITTED", { pane_id: 24, workspace: null, is_default: true }, 24),
        win("PANE_CLOSED", { pane_id: 24, had_session: false }, 24),
      ],
    ],
    [
      "S4",
      [
        win("PANE_OPENED", { pane_id: 34, cause: "split" }, 34),
        win(
          "PICKER_FOLDER_ARMED",
          { pane_id: 34, workspace: null, is_default: true, source: "row" },
          34,
        ),
        win("PICKER_LINE_ENTERED", { pane_id: 34, line: "tone", cause: "picked" }, 34),
        win("PICKER_COMMITTED", { pane_id: 34, workspace: null, is_default: true }, 34),
        win("PICKER_COMMITTED", { pane_id: 34, workspace: null, is_default: true }, 34),
      ],
    ],
    [
      "S5",
      [
        win("PANE_OPENED", { pane_id: 5, cause: "split" }, 5),
        win("SESSION_ATTACH_STARTED", { session_id: "a" }, 5),
        win("SESSION_ATTACH_STARTED", { session_id: "b" }, 5),
        win(
          "TRANSCRIPT_ROW_DRAWN",
          { pane_id: 5, session_id: "a", seq: 3, kind: EnvelopeKind.ModelReply },
          5,
        ),
      ],
    ],
    [
      "S6",
      [
        win("PANE_OPENED", { pane_id: 6, cause: "split" }, 6),
        srv("SESSION_CREATED", {
          session_id: "s6",
          driver: "deterministic",
          workspace_shape: "sandbox",
        }),
        win("SESSION_OPEN_ACKED", { session_id: "s6", name: null, driver: "deterministic" }, 6),
      ],
    ],
    [
      "S8",
      [
        win("PANE_OPENED", { pane_id: 8, cause: "split" }, 8),
        win("TURN_SUBMITTED", { session_id: "s8", turn_index: 0, text_length: 1 }, 8),
      ],
    ],
    [
      "E8",
      [
        win(
          "TRANSCRIPT_SCROLLED",
          { pane_id: 18, at_bottom: false, following: true, pinned: false, cause: "content" },
          18,
        ),
      ],
    ],
  ];
  for (const [rule, recs] of plants) {
    const c = started();
    const got = broken(c, recs);
    assert.deepStrictEqual(
      got.map((b) => b.rule),
      [rule],
      `${rule}: ${JSON.stringify(got.map((b) => b.rule))}`,
    );
    assert.ok(Object.keys(got[0].context.state).length > 0, `${rule} carries the state it read`);
    assert.deepStrictEqual(
      got[0].context.recent.at(-1),
      recs.at(-1),
      `${rule}'s recent records end with the one that broke it`,
    );
  }
});

test("the recent records are the last RECENT, oldest first", () => {
  const c = started();
  for (let i = 0; i < RECENT + 5; i += 1)
    c.see(win("KEY_ROUTED", { key: "enter", target: "window", action: "none" }, null));
  const got = c.see(
    win("TRANSCRIPT_SCROLLED", {
      pane_id: 1,
      at_bottom: false,
      following: true,
      pinned: false,
      cause: "content",
    }),
  );
  assert.strictEqual(got[0].context.recent.length, RECENT);
});
