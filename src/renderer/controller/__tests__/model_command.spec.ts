// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// /model offers every model the picker lists, named by provider for a command-line program, marks
// the current one, and a pick sets the provider and the model and drops the thinking settings.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import type { FetchOpts, FetchResult, SubstrateClient } from "../../transport/substrate_client";
import type { PaneView } from "../pane_view";

interface Call {
  path: string;
  opts?: FetchOpts;
}

const oneModel = (id: string) => ({
  id,
  label: id,
  default_pin: id,
  pins: [{ id, label: id }],
});

const ROSTER: Partial<PaneView> = {
  driverRoster: ["Zeta/Cloud-Model:cloud", "claude", "codex", "grok"],
  driverGroups: [
    { label: "cli agents", entries: ["claude", "codex", "grok"] },
    { label: "ollama · cloud", entries: ["Zeta/Cloud-Model:cloud"] },
  ],
  cliVersions: {
    claude: {
      families: [oneModel("claude-opus-5-6"), oneModel("claude-sonnet-5-6")],
      default_family: "claude-opus-5-6",
    },
    codex: { families: [oneModel("claude-opus-5-6")], default_family: "claude-opus-5-6" },
    grok: { families: [], default_family: null, unread: "grok agent stdio exited 1: no" },
  },
};

const ENTRIES = [
  "claude claude-opus-5-6",
  "claude claude-sonnet-5-6",
  "codex claude-opus-5-6",
  "Zeta/Cloud-Model:cloud",
];

const HELD = { driver_version: "old", num_ctx: 32768, think: true, reasoning_effort: "high" };

function paneWithRoster(
  delta: Partial<PaneView> = {},
  held: Record<string, unknown> = HELD,
): {
  controller: RunController;
  calls: Call[];
} {
  const calls: Call[] = [];
  const client = {
    fetchJson: (path: string, opts?: FetchOpts): Promise<FetchResult<unknown>> => {
      calls.push({ path, opts });
      const body = opts?.body as { driver?: string; driver_params?: unknown } | undefined;
      const data = body ?? { driver: delta.driver, driver_params: held };
      return Promise.resolve({ ok: true, data });
    },
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const controller = new RunController(client);
  (controller as unknown as { patch(d: Partial<PaneView>): void }).patch({ ...ROSTER, ...delta });
  return { controller, calls };
}

const lastRow = (controller: RunController) =>
  controller.snapshot().transcript[controller.snapshot().transcript.length - 1];

const patched = (calls: Call[]) =>
  calls.filter((call) => call.opts?.method === "PATCH").map((call) => call.opts?.body);

const modelCommand = (controller: RunController) =>
  controller.commands.slashCatalog().find((command) => command.name === "model");

void test("/model offers one entry per model the picker lists, in the picker's order", () => {
  const { controller } = paneWithRoster();
  assert.deepStrictEqual(modelCommand(controller)?.choices, ENTRIES);
});

void test("/model marks the current model's entry", () => {
  const marked = (delta: Partial<PaneView>) =>
    modelCommand(paneWithRoster(delta).controller)?.current;
  assert.strictEqual(marked({}), null);
  assert.strictEqual(marked({ driver: "claude" }), "claude claude-opus-5-6");
  assert.strictEqual(
    marked({ driver: "claude", driverVersion: { claude: "claude-sonnet-5-6" } }),
    "claude claude-sonnet-5-6",
  );
  assert.strictEqual(marked({ driver: "Zeta/Cloud-Model:cloud" }), "Zeta/Cloud-Model:cloud");
});

void test("a session's manifest names the current model, after a reload as after a pick", () => {
  const { controller } = paneWithRoster();
  controller.manifest.load({
    driver: "claude",
    driver_params: { driver_version: "claude-sonnet-5-6" },
  });
  assert.strictEqual(modelCommand(controller)?.current, "claude claude-sonnet-5-6");
  controller.manifest.load({ driver: "claude", driver_params: null });
  assert.strictEqual(modelCommand(controller)?.current, "claude claude-opus-5-6");
});

void test("a new provider and model mid-session PATCH both and drop the thinking settings", async () => {
  const { controller, calls } = paneWithRoster({
    sessionId: "s_first",
    driver: "codex",
    think: true,
    reasoningEffort: "high",
  });
  await controller.commands.submitLine("/model claude claude-sonnet-5-6");
  assert.deepStrictEqual(patched(calls), [
    { driver: "claude", driver_params: { num_ctx: 32768, driver_version: "claude-sonnet-5-6" } },
  ]);
  assert.strictEqual(controller.snapshot().driver, "claude");
  assert.strictEqual(controller.snapshot().driverVersion.claude, "claude-sonnet-5-6");
  assert.strictEqual(controller.snapshot().think, null);
  assert.strictEqual(controller.snapshot().reasoningEffort, null);
  assert.strictEqual(
    lastRow(controller).text,
    "model set to claude claude-sonnet-5-6; it applies from the next message",
  );
});

for (const name of ["Zeta/Cloud-Model:cloud", "claude", "grok", "deterministic"]) {
  void test(`/model ${name} mid-session sends the driver and no version`, async () => {
    const { controller, calls } = paneWithRoster({
      sessionId: "s_first",
      driver: "codex",
      driverVersion: { claude: "claude-sonnet-5-6" },
    });
    await controller.commands.submitLine(`/model ${name}`);
    assert.deepStrictEqual(patched(calls), [{ driver: name, driver_params: { num_ctx: 32768 } }]);
    assert.strictEqual(controller.snapshot().driver, name);
    assert.strictEqual(controller.snapshot().driverVersion[name], undefined);
  });
}

void test("a change that leaves no setting clears driver_params", async () => {
  const { controller, calls } = paneWithRoster(
    { sessionId: "s_first", driver: "claude" },
    { think: false },
  );
  await controller.commands.submitLine("/model Zeta/Cloud-Model:cloud");
  assert.deepStrictEqual(patched(calls), [
    { driver: "Zeta/Cloud-Model:cloud", driver_params: null },
  ]);
});

void test("picking the model the session already runs keeps its thinking settings", async () => {
  const held = { driver_version: "claude-opus-5-6", think: true };
  const { controller, calls } = paneWithRoster({ sessionId: "s_first", driver: "claude" }, held);
  await controller.commands.submitLine("/model claude claude-opus-5-6");
  assert.deepStrictEqual(patched(calls), [{ driver: "claude", driver_params: held }]);
  assert.strictEqual(controller.snapshot().think, true);
});

for (const name of ["claude claude-opus-5-6", "claude"]) {
  void test(`/model ${name} on the provider's default keeps the thinking settings`, async () => {
    const delta = { sessionId: "s_first", driver: "claude", think: true };
    const { controller, calls } = paneWithRoster(delta, { think: true });
    await controller.commands.submitLine(`/model ${name}`);
    const sent = patched(calls) as { driver_params: { think?: boolean } }[];
    assert.strictEqual(sent[0].driver_params.think, true);
    assert.strictEqual(controller.snapshot().think, true);
  });
}

void test("before a session opens, /model picks the provider and the model and sends nothing", async () => {
  const { controller, calls } = paneWithRoster({ think: true, reasoningEffort: "high" });
  await controller.commands.submitLine("/model codex claude-opus-5-6");
  assert.strictEqual(controller.snapshot().driver, "codex");
  assert.strictEqual(controller.snapshot().driverVersion.codex, "claude-opus-5-6");
  assert.strictEqual(controller.snapshot().think, null);
  assert.strictEqual(controller.snapshot().reasoningEffort, null);
  await controller.commands.submitLine("/model codex");
  assert.strictEqual(controller.snapshot().driver, "codex");
  assert.strictEqual(controller.snapshot().driverVersion.codex, undefined);
  assert.deepStrictEqual(
    calls.filter((call) => call.opts?.method === "PATCH" || call.path === "/api/session"),
    [],
  );
});

for (const sessionId of ["s_first", null]) {
  void test(`an unknown name is refused and sends nothing (session ${sessionId})`, async () => {
    const { controller, calls } = paneWithRoster({ sessionId, driver: "claude" });
    await controller.commands.submitLine("/model claude nothing-listed");
    assert.strictEqual(calls.length, 0);
    assert.strictEqual(controller.snapshot().driver, "claude");
    assert.strictEqual(
      lastRow(controller).text,
      "model not changed: claude nothing-listed is not in the model list",
    );
    assert.strictEqual(lastRow(controller).kind, "ControlRefused");
  });
}
