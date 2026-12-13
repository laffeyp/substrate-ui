// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a refused save says: the daemon's `detail` when it sends one, else its `error`, else the
// status. A damaged record answers 410 `record_torn` with a detail a person can read.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { refusalDetail } from "../editor/save_refusal";

const DETAIL = "This session's record is damaged at seq 35. Nothing was written to it.";

void test("a refused save says the detail the daemon sent", async () => {
  const answer = new Response(JSON.stringify({ error: "record_torn", detail: DETAIL }), {
    status: 410,
  });
  assert.strictEqual(await refusalDetail(answer), DETAIL);
});

void test("without a detail it says the error", async () => {
  const answer = new Response(JSON.stringify({ error: "the record was busy" }), { status: 503 });
  assert.strictEqual(await refusalDetail(answer), "the record was busy");
});

void test("without a body it says the status", async () => {
  assert.strictEqual(await refusalDetail(new Response("bad gateway", { status: 502 })), "HTTP 502");
});
