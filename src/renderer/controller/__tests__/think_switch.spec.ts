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
import { RunController } from "../run_controller";
import type { FetchOpts, FetchResult, SubstrateClient } from "../../transport/substrate_client";

interface Call {
  path: string;
  opts?: FetchOpts;
}

function controller(replies: FetchResult<unknown>[]): { ctl: RunController; calls: Call[] } {
  const calls: Call[] = [];
  const client = {
    fetchJson: async (path: string, opts?: FetchOpts): Promise<FetchResult<unknown>> => {
      calls.push({ path, opts });
      return replies.shift() ?? ({ ok: true, data: {} } as FetchResult<unknown>);
    },
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  return { ctl: new RunController(client), calls };
}

const bind = (ctl: RunController) =>
  (ctl as unknown as { patch(d: { sessionId: string }): void }).patch({ sessionId: "s_test" });

const roster = (
  ctl: RunController,
  driver: string,
  entry: { levels: string[]; default: string | null; can_disable: boolean },
) =>
  (
    ctl as unknown as {
      patch(d: { driver: string; reasoningLevels: Record<string, typeof entry> }): void;
    }
  ).patch({ driver, reasoningLevels: { [driver]: entry } });

void test("/think off merges over the session's current driver_params", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { driver_version: "opus-4-8", num_ctx: 32768 } } },
    {
      ok: true,
      data: { driver_params: { driver_version: "opus-4-8", num_ctx: 32768, think: false } },
    },
  ]);
  bind(ctl);
  await ctl.manifest.setThink("off");
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].opts?.method ?? "GET", "GET");
  assert.strictEqual(calls[1].opts?.method, "PATCH");
  assert.deepStrictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, {
    driver_version: "opus-4-8",
    num_ctx: 32768,
    think: false,
  });
  assert.strictEqual(ctl.snapshot().think, false);
});

void test("/think auto deletes think and leaves the other keys alone", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { driver_version: "gpt-5", think: true } } },
    { ok: true, data: { driver_params: { driver_version: "gpt-5" } } },
  ]);
  bind(ctl);
  await ctl.manifest.setThink("auto");
  assert.deepStrictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, {
    driver_version: "gpt-5",
  });
  assert.strictEqual(ctl.snapshot().think, null);
});

void test("/think auto with no other params clears the dict, which the server reads as clear", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { think: true } } },
    { ok: true, data: { driver_params: null } },
  ]);
  bind(ctl);
  await ctl.manifest.setThink("auto");
  assert.strictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, null);
  assert.strictEqual(ctl.snapshot().think, null);
});

void test("/think offers the model's advertised levels, auto current until a pick", () => {
  const { ctl } = controller([]);
  roster(ctl, "m", { levels: ["low", "high", "max"], default: "high", can_disable: true });
  const entry = ctl.commands.slashCatalog().find((command) => command.name === "think");
  assert.ok(entry, "/think is listed");
  assert.deepStrictEqual(entry.choices, ["off", "auto", "low", "high", "max"]);
  assert.strictEqual(entry.current, "auto");
  assert.strictEqual(entry.usage, "/think <off|auto|low|high|max>");
});

void test("/think offers the picked CLI model's levels, its provider's default lit", () => {
  const { ctl } = controller([]);
  roster(ctl, "codex", { levels: ["low", "high"], default: null, can_disable: false });
  (
    ctl as unknown as {
      patch(d: { cliVersions: unknown; driverVersion: Record<string, string> }): void;
    }
  ).patch({
    cliVersions: {
      codex: {
        families: [
          { id: "a", label: "A", default_pin: "a", pins: [{ id: "a", label: "A" }] },
          { id: "b", label: "B", default_pin: "b", pins: [{ id: "b", label: "B" }] },
        ],
        default_family: "a",
        reasoning: { a: ["low", "high"], b: ["low", "medium", "xhigh"] },
        default_reasoning: { a: "low", b: "medium" },
        unread: null,
      },
    },
    driverVersion: { codex: "b" },
  });
  const entry = ctl.commands.slashCatalog().find((command) => command.name === "think");
  assert.deepStrictEqual(entry?.choices, ["auto", "low", "medium", "xhigh"]);
  assert.strictEqual(entry?.current, "medium");
});

void test("a boolean-only model offers off/auto/on; a non-thinking model offers only auto", () => {
  const { ctl } = controller([]);
  roster(ctl, "b", { levels: ["on"], default: "on", can_disable: true });
  assert.deepStrictEqual(
    ctl.commands.slashCatalog().find((command) => command.name === "think")?.choices,
    ["off", "auto", "on"],
  );
  roster(ctl, "n", { levels: [], default: null, can_disable: false });
  const nonThinking = ctl.commands.slashCatalog().find((command) => command.name === "think");
  assert.deepStrictEqual(nonThinking?.choices, ["auto"]);
  assert.strictEqual(nonThinking?.usage, "/think <auto>");
});

void test("/think with no argument prints the current value and sends no request", async () => {
  const { ctl, calls } = controller([]);
  roster(ctl, "m", { levels: ["low", "high", "max"], default: "high", can_disable: true });
  bind(ctl);
  await ctl.commands.submitLine("/think");
  assert.strictEqual(calls.length, 0);
  const last = ctl.snapshot().transcript[ctl.snapshot().transcript.length - 1];
  assert.strictEqual(last.text, "think: auto. use /think <off|auto|low|high|max>.");
  assert.strictEqual(last.kind, "ControlSet");
});

void test("/think with no argument on a non-thinking model says it has no thinking control", async () => {
  const { ctl, calls } = controller([]);
  roster(ctl, "n", { levels: [], default: null, can_disable: false });
  bind(ctl);
  await ctl.commands.submitLine("/think");
  assert.strictEqual(calls.length, 0);
  const last = ctl.snapshot().transcript[ctl.snapshot().transcript.length - 1];
  assert.strictEqual(last.text, "think: this model has no thinking control.");
  assert.strictEqual(last.kind, "ControlSet");
});

void test("a model's level routes through /think to reasoning_effort", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: { driver_version: "x" } } },
    { ok: true, data: { driver_params: { driver_version: "x", reasoning_effort: "high" } } },
  ]);
  roster(ctl, "m", { levels: ["low", "high", "max"], default: "high", can_disable: true });
  bind(ctl);
  await ctl.commands.submitLine("/think high");
  const last = calls[calls.length - 1];
  assert.strictEqual(last.opts?.method, "PATCH");
  assert.deepStrictEqual((last.opts?.body as { driver_params: unknown }).driver_params, {
    driver_version: "x",
    reasoning_effort: "high",
  });
  assert.strictEqual(ctl.snapshot().reasoningEffort, "high");
});

void test("a boolean-only model routes /think on to think true", async () => {
  const { ctl, calls } = controller([
    { ok: true, data: { driver_params: {} } },
    { ok: true, data: { driver_params: { think: true } } },
  ]);
  roster(ctl, "b", { levels: ["on"], default: "on", can_disable: true });
  bind(ctl);
  await ctl.commands.submitLine("/think on");
  const patched = (calls[calls.length - 1].opts?.body as { driver_params: Record<string, unknown> })
    .driver_params;
  assert.deepStrictEqual(patched, { think: true });
  assert.strictEqual(ctl.snapshot().think, true);
});

void test("/think high sets reasoning_effort and clears think, snapshot shows the level", async () => {
  const { ctl, calls } = controller([
    {
      ok: true,
      data: { driver_params: { driver_version: "opus-4-8", num_ctx: 32768, think: true } },
    },
    {
      ok: true,
      data: {
        driver_params: { driver_version: "opus-4-8", num_ctx: 32768, reasoning_effort: "high" },
      },
    },
  ]);
  bind(ctl);
  await ctl.manifest.setReasoningEffort("high");
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].opts?.method ?? "GET", "GET");
  assert.strictEqual(calls[1].opts?.method, "PATCH");
  assert.deepStrictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, {
    driver_version: "opus-4-8",
    num_ctx: 32768,
    reasoning_effort: "high",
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
  await ctl.manifest.setThink("off");
  assert.deepStrictEqual((calls[1].opts?.body as { driver_params: unknown }).driver_params, {
    driver_version: "opus-4-8",
    think: false,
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
  await ctl.manifest.setThink("auto");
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
  await ctl.manifest.setThink("on");
  const patched = (calls[1].opts?.body as { driver_params: Record<string, unknown> }).driver_params;
  assert.deepStrictEqual(patched, { think: true });
  assert.strictEqual("reasoning_effort" in patched, false);
  assert.strictEqual(ctl.snapshot().think, true);
  assert.strictEqual(ctl.snapshot().reasoningEffort, null);
});

void test("a level the model does not advertise is refused with the offered list and sends no PATCH", async () => {
  const { ctl, calls } = controller([]);
  roster(ctl, "m", { levels: ["low", "high", "max"], default: "high", can_disable: true });
  bind(ctl);
  await ctl.commands.submitLine("/think minimal");
  assert.strictEqual(calls.length, 0);
  const last = ctl.snapshot().transcript[ctl.snapshot().transcript.length - 1];
  assert.strictEqual(
    last.text,
    'think: unknown option "minimal". use /think <off|auto|low|high|max>.',
  );
  assert.strictEqual(last.kind, "ControlRefused");
});

void test("before a session opens, /think high is the pick the open carries", async () => {
  const { ctl, calls } = controller([]);
  await ctl.manifest.setReasoningEffort("high");
  assert.strictEqual(ctl.snapshot().reasoningEffort, "high");
  assert.strictEqual(ctl.snapshot().think, null);
  assert.strictEqual(calls.length, 0);
  await ctl.manifest.setThink("off");
  assert.strictEqual(ctl.snapshot().think, false);
  assert.strictEqual(ctl.snapshot().reasoningEffort, null);
});

void test("before a session opens, /think is the pick the open carries and no request goes out", async () => {
  const { ctl, calls } = controller([]);
  await ctl.manifest.setThink("off");
  assert.strictEqual(ctl.snapshot().think, false);
  assert.strictEqual(calls.length, 0);
  await ctl.manifest.setThink("auto");
  assert.strictEqual(ctl.snapshot().think, null);
});
