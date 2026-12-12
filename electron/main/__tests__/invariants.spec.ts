// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The runtime checker (electron/main/invariants, plan 2026-11-05-sdd-signals item 5, sprint 373). A
// pane's normal run breaks nothing: its picker, its session's open, two turns, the session ending,
// a resumed turn, a reattach of the same session, a second session after the pane reopens. Then one
// planted violation of each rule (S1, S3, S4 four ways, S5, S6, S8, E8) breaks that rule once, with
// the state it read and the recent records, the offending one last.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { createRequire } from "node:module";
import { EnvelopeKind } from "../../../web/vocabulary/envelope_kinds.gen";

type Rec = {
  process: string;
  window_id: number | null;
  pane_id?: number | null;
  name: string;
  payload?: Record<string, unknown>;
};
type Broken = {
  rule: string;
  window_id: number | null;
  context: { state: Record<string, unknown>; recent: Rec[] };
};
const { createChecker, RECENT } = createRequire(__filename)("../invariants/checker.ts") as {
  createChecker: () => { see: (r: Rec) => Broken[] };
  RECENT: number;
};

const main = (name: string, payload: Record<string, unknown> = {}): Rec => ({
  process: "main",
  window_id: null,
  name,
  payload,
});
const srv = (name: string, payload: Record<string, unknown> = {}): Rec => ({
  process: "server",
  window_id: null,
  name,
  payload,
});
const win = (
  name: string,
  payload: Record<string, unknown> = {},
  pane: number | null = 1,
  windowId = 1,
): Rec => ({ process: "window", window_id: windowId, pane_id: pane, name, payload });

/** A started window: main's and window 1's first records. */
function started() {
  const c = createChecker();
  assert.deepStrictEqual(c.see(main("APP_BOOTED")), []);
  assert.deepStrictEqual(c.see(win("WINDOW_BOOTED", { vocab_version: "0.20" }, null)), []);
  assert.deepStrictEqual(c.see(srv("SERVER_STARTED", { port: 1 })), []);
  return c;
}
const picked = (pane = 1): Rec[] => [
  win("PANE_OPENED", { pane_id: pane, cause: "start" }, pane),
  win(
    "PICKER_FOLDER_ARMED",
    { pane_id: pane, workspace: null, is_default: true, source: "row" },
    pane,
  ),
  win("PICKER_LINE_ENTERED", { pane_id: pane, line: "guidance", cause: "picked" }, pane),
  win("PICKER_LINE_ENTERED", { pane_id: pane, line: "length", cause: "picked" }, pane),
  win("PICKER_LINE_ENTERED", { pane_id: pane, line: "tone", cause: "picked" }, pane),
  win("PICKER_COMMITTED", { pane_id: pane, workspace: null, is_default: true }, pane),
  win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }, pane),
  srv("SESSION_CREATED", { session_id: "s1", driver: "deterministic", workspace_shape: "sandbox" }),
  win("SESSION_OPEN_ACKED", { session_id: "s1", name: null, driver: "deterministic" }, pane),
  win("PANE_BOUND", { pane_id: pane, binding: "session", how: "picker", session_id: "s1" }, pane),
];

function broken(c: { see: (r: Rec) => Broken[] }, recs: Rec[]): Broken[] {
  return recs.flatMap((r) => c.see(r));
}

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

test("S1: a stream whose first record is not its boot record", () => {
  assert.deepStrictEqual(
    createChecker()
      .see(main("TRACE_OPENED", { process: "main" }))
      .map((b) => b.rule),
    ["S1"],
  );
  const c = started();
  assert.deepStrictEqual(
    c.see(win("PANE_OPENED", { pane_id: 1, cause: "start" }, 1, 2)).map((b) => b.rule),
    ["S1"],
  );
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

// The timing rules (sprint 375), on a clock the test moves.
function clocked() {
  let t = 0;
  const c = (
    createRequire(__filename)("../invariants/checker.ts") as {
      createChecker: (now: () => number) => { see: (r: Rec) => Broken[]; tick: () => Broken[] };
    }
  ).createChecker(() => t);
  c.see(main("APP_BOOTED"));
  c.see(win("WINDOW_BOOTED", { vocab_version: "0.21" }, null));
  c.see(srv("SERVER_STARTED", { port: 1 }));
  return {
    c,
    at: (ms: number) => {
      t = ms;
    },
  };
}

test("answers inside their windows break no timing rule", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  const step = (ms: number, r: Rec) => {
    at(ms);
    seen.push(...c.see(r));
  };
  step(0, main("SERVER_SPAWNED", { pid: 1, packaged: false }));
  step(4_900, main("SERVER_BOUND", { port: 1, ms: 4_900 }));
  step(
    5_000,
    win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }),
  );
  step(
    14_800,
    srv("SESSION_CREATED", {
      session_id: "s1",
      driver: "deterministic",
      workspace_shape: "sandbox",
    }),
  );
  step(
    14_900,
    win("SESSION_OPEN_ACKED", { session_id: "s1", name: null, driver: "deterministic" }),
  );
  step(15_000, win("STREAM_BATCH_FOLDED", { count: 2, first_seq: 7, last_seq: 8 }));
  step(
    15_900,
    win("TRANSCRIPT_ROW_DRAWN", {
      pane_id: 1,
      session_id: "s1",
      seq: 7,
      kind: EnvelopeKind.ModelReply,
    }),
  );
  step(
    16_000,
    win("TRANSCRIPT_ROWS_SKIPPED", { count: 1, reasons: { hidden_kind: 1 }, last_seq: 8 }),
  );
  step(16_000, win("TURN_SUBMITTED", { session_id: "s1", turn_index: 0, text_length: 5 }));
  step(24_900, srv("TURN_ACCEPTED", { session_id: "s1", turn_index: 0, attachments: 0 }));
  step(25_000, win("TURN_ACK", { session_id: "s1" }));
  step(30_000, main("APP_QUIT_REQUESTED", { cause: "menu" }));
  at(74_000);
  seen.push(...c.tick());
  step(
    74_900,
    main("APP_QUIT_COMPLETED", {
      server_exit_code: 0,
      windows_opened: 1,
      signals_written: 20,
      signals_lost: 0,
    }),
  );
  at(200_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
  );
});

test("a wait whose pane or window is gone breaks nothing", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  seen.push(...c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 1, last_seq: 1 }, 2)));
  seen.push(...c.see(win("PANE_CLOSED", { pane_id: 2, had_session: true }, 2)));
  seen.push(...c.see(win("SESSION_ATTACH_STARTED", { session_id: "s" }, 1)));
  seen.push(...c.see(win("TURN_SUBMITTED", { session_id: "s", turn_index: 0, text_length: 1 }, 1)));
  seen.push(...c.see(win("WINDOW_BOOTED", { vocab_version: "0.21" }, null)));
  seen.push(
    ...c.see(
      win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }, 1),
    ),
  );
  seen.push(...c.see({ process: "main", window_id: 1, name: "WINDOW_CLOSED", payload: {} }));
  at(100_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
  );
});

test("each timing rule breaks once its window passes, found by tick or by the next record", () => {
  const cases: [string, Rec, number][] = [
    ["T1", main("SERVER_SPAWNED", { pid: 1, packaged: false }), 5_001],
    ["T3", main("APP_QUIT_REQUESTED", { cause: "menu" }), 45_001],
    ["T4", win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 9, last_seq: 9 }), 1_001],
    [
      "T5",
      win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }),
      10_001,
    ],
    ["T6", win("TURN_SUBMITTED", { session_id: "s", turn_index: 0, text_length: 1 }), 10_001],
  ];
  for (const [rule, from, late] of cases) {
    for (const by of ["tick", "record"]) {
      const { c, at } = clocked();
      c.see(from);
      at(late - 2);
      assert.deepStrictEqual(c.tick(), [], `${rule} inside its window`);
      at(late);
      const got =
        by === "tick"
          ? c.tick()
          : c.see(win("KEY_ROUTED", { key: "enter", target: "window", action: "none" }, null));
      assert.deepStrictEqual(
        got.map((b) => b.rule),
        [rule],
        `${rule} by ${by}`,
      );
      const state = got[0].context.state as { from: Rec; waited_ms: number; within_ms: number };
      assert.deepStrictEqual(state.from, from);
      assert.ok(state.waited_ms > state.within_ms);
      assert.strictEqual(got[0].window_id, from.process === "window" ? 1 : null);
    }
  }
});

// Sprint 535: T4 is a progress watchdog, not a per-envelope wait. A pane that keeps drawing drains
// a batched backlog without breaking it; a pane that stops drawing with rows pending breaks it
// once.
test("T4: a backlog that keeps draining breaks nothing, even when a row's own draw lags past the window", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  const step = (ms: number, r: Rec) => {
    at(ms);
    seen.push(...c.see(r));
  };
  // 20 envelopes fold in one frame batch (sprint 524/532), appended high-water seq 19 at t=0.
  step(0, win("STREAM_BATCH_FOLDED", { count: 20, first_seq: 0, last_seq: 19 }));
  // The backlog drains one row every 700 ms (under the 1,000 ms window) over ~14 s. Row 0 draws at
  // t=800 (lag 800 from its append); row 5, appended at t=5, draws at t=4,300 — a >1,000 ms lag
  // from its own append, yet no break, because the pane never stops drawing.
  for (let i = 0; i < 20; i += 1)
    step(
      800 + i * 700,
      win("TRANSCRIPT_ROW_DRAWN", {
        pane_id: 1,
        session_id: null,
        seq: i,
        kind: EnvelopeKind.ModelReply,
      }),
    );
  assert.ok(800 + 5 * 700 - 5 > 1_000, "row 5's draw does lag its append past the window");
  at(200_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
    JSON.stringify(seen.map((b) => b.rule)),
  );
});

test("T4: rows the window leaves undrawn break nothing while the latest row is drawn (sprint 529)", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  const step = (ms: number, r: Rec) => {
    at(ms);
    seen.push(...c.see(r));
  };
  // 30 rows fold in one frame batch, appended high-water seq 29 at t=0.
  step(0, win("STREAM_BATCH_FOLDED", { count: 30, first_seq: 0, last_seq: 29 }));
  // The windowed transcript (sprint 529) draws the first ten and the last ten; the middle (seqs
  // 10-19) scroll out of the DOM window and are never drawn or skipped — as 229 rows were in the W1
  // replay.
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]) {
    step(
      100 + i,
      win("TRANSCRIPT_ROW_DRAWN", {
        pane_id: 1,
        session_id: null,
        seq: i,
        kind: EnvelopeKind.ModelReply,
      }),
    );
  }
  // At rest the highest appended seq (29) is drawn, so the pane is not behind, now or ever.
  at(1_000_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
    JSON.stringify(seen.map((b) => b.rule)),
  );
});

test("T4: a pane with a row appended that then draws or skips nothing for its window breaks T4 once", () => {
  const { c, at } = clocked();
  at(1_000);
  assert.deepStrictEqual(
    c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 1, last_seq: 1 })),
    [],
  );
  at(1_999);
  assert.deepStrictEqual(c.tick(), [], "inside the window");
  at(2_001);
  const got = c.tick();
  assert.deepStrictEqual(
    got.map((b) => b.rule),
    ["T4"],
  );
  const state = got[0].context.state as { from: Rec; waited_ms: number; within_ms: number };
  assert.strictEqual(state.from.name, "STREAM_BATCH_FOLDED");
  assert.ok(state.waited_ms > state.within_ms);
  assert.strictEqual(got[0].window_id, 1);
  at(4_000);
  assert.deepStrictEqual(
    c.tick().map((b) => b.rule),
    [],
    "a persistent stall does not re-break every tick",
  );
  // A draw that answers the pending append clears the backlog; a later tick finds nothing.
  at(4_100);
  c.see(
    win("TRANSCRIPT_ROW_DRAWN", {
      pane_id: 1,
      session_id: null,
      seq: 1,
      kind: EnvelopeKind.ModelReply,
    }),
  );
  at(6_000);
  assert.deepStrictEqual(
    c.tick().map((b) => b.rule),
    [],
    "answered: no backlog, no break",
  );
});

// The server's records (sprint 376, vocabulary v0.22).

test("the server's records paired with the window's and main's break no rule", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  const step = (ms: number, r: Rec) => {
    at(ms);
    seen.push(...c.see(r));
  };
  step(0, main("SERVER_BOUND", { port: 9, ms: 100 }));
  step(200, srv("SERVER_STARTED", { port: 9 }));
  step(
    300,
    srv("SESSION_CREATED", {
      session_id: "other-client",
      driver: "deterministic",
      workspace_shape: "sandbox",
    }),
  );
  step(
    400,
    win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }),
  );
  step(
    500,
    srv("SESSION_CREATED", {
      session_id: "s1",
      driver: "deterministic",
      workspace_shape: "sandbox",
    }),
  );
  step(600, win("SESSION_OPEN_ACKED", { session_id: "s1", name: null, driver: "deterministic" }));
  step(700, win("TURN_SUBMITTED", { session_id: "s1", turn_index: 0, text_length: 5 }));
  step(800, srv("TURN_ACCEPTED", { session_id: "s1", turn_index: 0, attachments: 0 }));
  step(900, win("TURN_ACK", { session_id: "s1" }));
  step(950, srv("TURN_ACCEPTED", { session_id: "s1", turn_index: 1, attachments: 0 }));
  step(1_000, win("TURN_SUBMITTED", { session_id: "s1", turn_index: 1, text_length: 1 }));
  step(1_100, srv("API_REFUSED", { area: "turn", status: 409, cause: "_turn:3200" }));
  step(1_200, win("TURN_REFUSED", { failure_class: "http_error", detail: "busy" }));
  step(1_300, win("TURN_SUBMITTED", { session_id: "s1", turn_index: 1, text_length: 1 }));
  step(1_400, win("TURN_REFUSED", { failure_class: "network", detail: "offline" }));
  at(100_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
  );
  const early = clocked();
  early.c.see(srv("SERVER_STARTED", { port: 7 }));
  early.c.see(main("SERVER_BOUND", { port: 7, ms: 90 }));
  early.at(100_000);
  assert.deepStrictEqual(
    early.c.tick().map((b) => b.rule),
    [],
    "a SERVER_STARTED read before main's bind answers T2",
  );
  // v0.24 (P-0.24-T1-T2-END-AT-EXIT): a server that exits ends the waits on its start.
  for (const before of [
    [main("SERVER_SPAWNED", { pid: 1, packaged: false })],
    [main("SERVER_BOUND", { port: 8, ms: 90 })],
  ]) {
    const dead = clocked();
    dead.c.see(main("APP_BOOTED"));
    for (const r of before) dead.c.see(r);
    dead.c.see(
      main("SERVER_EXITED", {
        code: 1,
        signal: null,
        expected: false,
        error_type: "FileExistsError",
      }),
    );
    dead.at(100_000);
    assert.deepStrictEqual(
      dead.c.tick().map((b) => b.rule),
      [],
      `SERVER_EXITED after ${before[0].name} ends its wait`,
    );
  }
});

test("each planted break of a server pairing breaks its rule", () => {
  const cases: [string, Rec[]][] = [
    [
      "S7",
      [
        win("SESSION_OPEN_REQUESTED", { driver: "d", workspace: null, bundle: null }),
        win("SESSION_OPEN_ACKED", { session_id: "nobody", name: null, driver: "d" }),
      ],
    ],
    [
      "S7",
      [
        srv("SESSION_CREATED", { session_id: "s", driver: "d", workspace_shape: "sandbox" }),
        win("SESSION_OPEN_REQUESTED", { driver: "d", workspace: null, bundle: null }, 2),
        win("SESSION_OPEN_ACKED", { session_id: "s", name: null, driver: "d" }, 2),
        win("SESSION_OPEN_REQUESTED", { driver: "d", workspace: null, bundle: null }, 3),
        win("SESSION_OPEN_ACKED", { session_id: "s", name: null, driver: "d" }, 3),
      ],
    ],
    ["S8", [win("TURN_ACK", { session_id: "s" }, null)]],
    ["S9", [win("SESSION_OPEN_REFUSED", { failure_class: "http_error", detail: "400" }, null)]],
  ];
  for (const [rule, recs] of cases) {
    const { c } = clocked();
    const got = recs.flatMap((r) => c.see(r)).map((b) => b.rule);
    assert.deepStrictEqual(got, [rule], `${rule}: ${JSON.stringify(got)}`);
  }
  const fresh = createChecker();
  assert.deepStrictEqual(
    fresh
      .see(srv("STORE_SCANNED", { sessions_found: 0, parked: 0, interrupted: 0 }))
      .map((b) => b.rule),
    ["S1"],
    "S1: the server's first record",
  );
  // v0.24 (P-0.24-S1-SERVER-CRASH): a server that dies before it binds writes the SERVER_UNCAUGHT
  // it dies of first.
  assert.deepStrictEqual(
    createChecker().see(
      srv("SERVER_UNCAUGHT", {
        thread: "MainThread",
        error_type: "FileExistsError",
        where: "install_registry",
      }),
    ),
    [],
    "S1: a server that died before it bound",
  );
  const { c, at } = clocked();
  c.see(main("SERVER_BOUND", { port: 5, ms: 100 }));
  at(15_001);
  assert.deepStrictEqual(
    c.tick().map((b) => b.rule),
    ["T2"],
  );
});

test("from the quit on, only the quit's own wait stays: a window's waits end and none opens", () => {
  const { c, at } = clocked();
  const seen: Broken[] = [];
  seen.push(...c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 38, last_seq: 38 })));
  at(500);
  seen.push(...c.see(main("APP_QUIT_REQUESTED", { cause: "menu" })));
  seen.push(...c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 39, last_seq: 39 })));
  at(20_000);
  seen.push(...c.tick());
  assert.deepStrictEqual(
    seen.map((b) => b.rule),
    [],
  );
  at(46_000);
  assert.deepStrictEqual(
    c.tick().map((b) => b.rule),
    ["T3"],
    "the quit's own wait still breaks",
  );
  const late = clocked();
  late.c.see(win("STREAM_BATCH_FOLDED", { count: 1, first_seq: 1, last_seq: 1 }));
  late.at(1_500);
  assert.deepStrictEqual(
    late.c.see(main("APP_QUIT_REQUESTED", { cause: "menu" })).map((b) => b.rule),
    ["T4"],
    "a wait late before the quit breaks",
  );
});

// Sprint 408: S11, an editor run opens before anything in it (v0.28, kept in v0.29).
const drawn = {
  tab_count: 0,
  left_folded: false,
  right_folded: false,
  bottom_folded: false,
  showing: "spine",
  left_tab: "files",
  dock: "bottom",
  sides_swapped: false,
  focus: false,
  tree_rows: 0,
  modified_dots: 0,
};
test("S11: editor runs that open, draw and close, a refusal at a picker, a pane closed mid-run and a reload break no rule", () => {
  const c = started();
  assert.deepStrictEqual(
    broken(c, [
      win("PANE_OPENED", { pane_id: 1, cause: "start" }),
      win("EDITOR_KEY_REFUSED", { key: "Meta+Shift+E", reason: "no_session" }),
      ...picked().slice(1),
      win("EDITOR_OPENED", {}),
      win("EDITOR_DRAWN", drawn),
      win("EDITOR_CLOSED", { tab_count: 0 }),
      win("EDITOR_OPENED", {}),
      win("EDITOR_DRAWN", drawn),
      win("PANE_CLOSED", { pane_id: 1, had_session: true }),
      win("PANE_OPENED", { pane_id: 1, cause: "split" }),
      win("EDITOR_OPENED", {}),
      win("WINDOW_BOOTED", { vocab_version: "0.29" }, null),
      win("EDITOR_OPENED", {}),
      win("EDITOR_CLOSED", { tab_count: 0 }),
    ]),
    [],
  );
});

test("S11: a second open, a close with none open, and an editor record outside a run each break it once", () => {
  const plants: Rec[][] = [
    [
      win("PANE_OPENED", { pane_id: 2, cause: "split" }, 2),
      win("EDITOR_OPENED", {}, 2),
      win("EDITOR_OPENED", {}, 2),
    ],
    [
      win("PANE_OPENED", { pane_id: 3, cause: "split" }, 3),
      win("EDITOR_CLOSED", { tab_count: 0 }, 3),
    ],
    [win("PANE_OPENED", { pane_id: 4, cause: "split" }, 4), win("EDITOR_DRAWN", drawn, 4)],
  ];
  for (const recs of plants) {
    const got = broken(started(), recs);
    assert.deepStrictEqual(
      got.map((b) => b.rule),
      ["S11"],
      JSON.stringify(recs.at(-1)),
    );
    assert.deepStrictEqual(got[0].context.recent.at(-1), recs.at(-1));
  }
});

// Sprint 431: S10, a follow mark is resolved once, by the call's seq (v0.40).
test("S10: marks confirmed and withdrawn, and a mark dropped when the run ends, break no rule", () => {
  const c = started();
  assert.deepStrictEqual(
    broken(c, [
      win("PANE_OPENED", { pane_id: 1, cause: "start" }),
      ...picked().slice(1),
      win("EDITOR_OPENED", {}),
      win("EDITOR_FOLLOW_MARKED", { seq: 21 }),
      win("EDITOR_FOLLOW_MARKED", { seq: 25 }),
      win("EDITOR_FOLLOW_CONFIRMED", { seq: 21, result_seq: 23, conflict: false }),
      win("EDITOR_FOLLOW_WITHDRAWN", { seq: 25, result_seq: 27 }),
      win("EDITOR_FOLLOW_MARKED", { seq: 31 }),
      win("EDITOR_CLOSED", { tab_count: 1 }),
      win("EDITOR_OPENED", {}),
      win("EDITOR_FOLLOW_MARKED", { seq: 31 }),
      win("EDITOR_FOLLOW_CONFIRMED", { seq: 31, result_seq: 33, conflict: true }),
    ]),
    [],
  );
});

test("S10: a second mark, a resolution with no mark, and a resolution after the run dropped its mark each break it once", () => {
  const open = (pane: number): Rec[] => [
    win("PANE_OPENED", { pane_id: pane, cause: "split" }, pane),
    win("EDITOR_OPENED", {}, pane),
  ];
  const plants: Rec[][] = [
    [
      ...open(2),
      win("EDITOR_FOLLOW_MARKED", { seq: 9 }, 2),
      win("EDITOR_FOLLOW_MARKED", { seq: 9 }, 2),
    ],
    [...open(3), win("EDITOR_FOLLOW_CONFIRMED", { seq: 9, result_seq: 11, conflict: false }, 3)],
    [
      ...open(4),
      win("EDITOR_FOLLOW_MARKED", { seq: 9 }, 4),
      win("EDITOR_CLOSED", { tab_count: 0 }, 4),
      win("EDITOR_OPENED", {}, 4),
      win("EDITOR_FOLLOW_WITHDRAWN", { seq: 9, result_seq: 11 }, 4),
    ],
  ];
  for (const recs of plants) {
    const got = broken(started(), recs);
    assert.deepStrictEqual(
      got.map((b) => b.rule),
      ["S10"],
      JSON.stringify(recs.at(-1)),
    );
  }
});
