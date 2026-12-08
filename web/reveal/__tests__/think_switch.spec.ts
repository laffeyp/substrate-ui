// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The thinking switch's merge over the session's driver_params (sprint 553; research r2 §4).
//
// PATCH /api/session/<id> replaces the whole driver_params dict, so /think must read the
// session's current params first and change the one key. A `{think}`-only PATCH that clobbered
// a picked driver_version or num_ctx is the failure this pins.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { SessionController } from "../../vm/session_controller";
import type { FetchOpts, FetchResult, SubstrateClient } from "../../vm/client";

interface Call { path: string; opts?: FetchOpts }

function controller(replies: FetchResult<unknown>[]): { ctl: SessionController; calls: Call[] } {
  const calls: Call[] = [];
  const client = {
    fetchJson: async (path: string, opts?: FetchOpts): Promise<FetchResult<unknown>> => {
      calls.push({ path, opts });
      return replies.shift() ?? ({ ok: true, data: {} } as FetchResult<unknown>);
    },
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  return { ctl: new SessionController(client), calls };
}

const bind = (ctl: SessionController) =>
  (ctl as unknown as { patch(d: { sessionId: string }): void }).patch({ sessionId: "s_test" });

void test("/think off merges over the session's current driver_params", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { driver_version: "opus-4-8", num_ctx: 32768 } } },
    { ok: true, data: { driver_params: { driver_version: "opus-4-8", num_ctx: 32768, think: false } } },
  ]);
  bind(ctl);
  await ctl.setThink("off");
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].opts?.method ?? "GET", "GET");
  assert.strictEqual(calls[1].opts?.method, "PATCH");
  assert.deepStrictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, {
    driver_version: "opus-4-8", num_ctx: 32768, think: false,
  });
  assert.strictEqual(ctl.snapshot().think, false);
});

void test("/think auto deletes think and leaves the other keys alone", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { driver_version: "gpt-5", think: true } } },
    { ok: true, data: { driver_params: { driver_version: "gpt-5" } } },
  ]);
  bind(ctl);
  await ctl.setThink("auto");
  assert.deepStrictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, { driver_version: "gpt-5" });
  assert.strictEqual(ctl.snapshot().think, null);
});

void test("/think auto with no other params clears the dict, which the server reads as clear", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { think: true } } },
    { ok: true, data: { driver_params: null } },
  ]);
  bind(ctl);
  await ctl.setThink("auto");
  assert.strictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, null);
  assert.strictEqual(ctl.snapshot().think, null);
});

void test("/think is in the slash catalog with the levels, auto current until a pick", () => {
  const { ctl } = controller([]);
  const entry = ctl.slashCatalog().find((c) => c.name === "think");
  assert.ok(entry, "/think is listed");
  assert.deepStrictEqual(entry.choices, ["on", "off", "auto", "minimal", "low", "medium", "high", "xhigh"]);
  assert.strictEqual(entry.current, "auto");
  assert.strictEqual(entry.usage, "/think <on|off|auto|minimal|low|medium|high|xhigh>");
  bind(ctl);
  const { ctl: bound } = controller([]);
  bind(bound);
  assert.strictEqual(bound.slashCatalog().find((c) => c.name === "think")?.current, "auto");
});

void test("/think with no argument prints the current value and sends no request", async () => {
  const { ctl, calls } = controller([]);
  bind(ctl);
  await ctl.submitLine("/think");
  assert.strictEqual(calls.length, 0);
  const last = ctl.snapshot().transcript[ctl.snapshot().transcript.length - 1];
  assert.strictEqual(last.text, "think: auto. use /think <on|off|auto|minimal|low|medium|high|xhigh>.");
  assert.strictEqual(last.kind, "ControlSet");
});

void test("/think high sets reasoning_effort and clears think, snapshot shows the level", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { driver_version: "opus-4-8", num_ctx: 32768, think: true } } },
    { ok: true, data: { driver_params: { driver_version: "opus-4-8", num_ctx: 32768, reasoning_effort: "high" } } },
  ]);
  bind(ctl);
  await ctl.setReasoningEffort("high");
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].opts?.method ?? "GET", "GET");
  assert.strictEqual(calls[1].opts?.method, "PATCH");
  assert.deepStrictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, {
    driver_version: "opus-4-8", num_ctx: 32768, reasoning_effort: "high",
  });
  assert.strictEqual(ctl.snapshot().reasoningEffort, "high");
  assert.strictEqual(ctl.snapshot().think, null);
});

void test("/think off clears a level: PATCH has think false and no reasoning_effort", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { driver_version: "opus-4-8", reasoning_effort: "high" } } },
    { ok: true, data: { driver_params: { driver_version: "opus-4-8", think: false } } },
  ]);
  bind(ctl);
  await ctl.setThink("off");
  assert.deepStrictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, {
    driver_version: "opus-4-8", think: false,
  });
  assert.strictEqual(ctl.snapshot().think, false);
  assert.strictEqual(ctl.snapshot().reasoningEffort, null);
});

void test("/think auto clears both think and reasoning_effort", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { driver_version: "gpt-5", reasoning_effort: "medium" } } },
    { ok: true, data: { driver_params: { driver_version: "gpt-5" } } },
  ]);
  bind(ctl);
  await ctl.setThink("auto");
  const patched = (calls[1].opts?.body as { driver_params: Record<string, unknown> }).driver_params;
  assert.deepStrictEqual(patched, { driver_version: "gpt-5" });
  assert.strictEqual("think" in patched, false);
  assert.strictEqual("reasoning_effort" in patched, false);
  assert.strictEqual(ctl.snapshot().think, null);
  assert.strictEqual(ctl.snapshot().reasoningEffort, null);
});

void test("/think on sets think true and carries no reasoning_effort", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { reasoning_effort: "low" } } },
    { ok: true, data: { driver_params: { think: true } } },
  ]);
  bind(ctl);
  await ctl.setThink("on");
  const patched = (calls[1].opts?.body as { driver_params: Record<string, unknown> }).driver_params;
  assert.deepStrictEqual(patched, { think: true });
  assert.strictEqual("reasoning_effort" in patched, false);
  assert.strictEqual(ctl.snapshot().think, true);
  assert.strictEqual(ctl.snapshot().reasoningEffort, null);
});

void test("/think turbo is refused with the usage and sends no PATCH", async () => {
  const { ctl, calls } = controller([]);
  bind(ctl);
  await ctl.submitLine("/think turbo");
  assert.strictEqual(calls.length, 0);
  const last = ctl.snapshot().transcript[ctl.snapshot().transcript.length - 1];
  assert.strictEqual(last.text, 'think: unknown option "turbo". use /think <on|off|auto|minimal|low|medium|high|xhigh>.');
  assert.strictEqual(last.kind, "ControlRefused");
});

void test("before a session opens, /think high is the pick the open carries", async () => {
  const { ctl, calls } = controller([]);
  await ctl.setReasoningEffort("high");
  assert.strictEqual(ctl.snapshot().reasoningEffort, "high");
  assert.strictEqual(ctl.snapshot().think, null);
  assert.strictEqual(calls.length, 0);
  await ctl.setThink("off");
  assert.strictEqual(ctl.snapshot().think, false);
  assert.strictEqual(ctl.snapshot().reasoningEffort, null);
});

void test("before a session opens, /think is the pick the open carries and no request goes out", async () => {
  const { ctl, calls } = controller([]);
  await ctl.setThink("off");
  assert.strictEqual(ctl.snapshot().think, false);
  assert.strictEqual(calls.length, 0);
  await ctl.setThink("auto");
  assert.strictEqual(ctl.snapshot().think, null);
});
