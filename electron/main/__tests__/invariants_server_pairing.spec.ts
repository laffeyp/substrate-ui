// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Cross-process server, window, and main record-pairing invariant tests.

import { test } from "node:test";
import assert from "node:assert";
import {
  clocked,
  createChecker,
  main,
  srv,
  win,
  type Broken,
  type Rec,
} from "./invariants_support";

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
