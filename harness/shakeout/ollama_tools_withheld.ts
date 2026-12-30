// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// An Ollama model that declares no tools answers a message, and its session says it has none
// (sprint 739).
//
// It runs on the live roster, in `gates:electron`: one session on the first model `/api/tags` lists
// whose `/api/show` capabilities hold `completion` and lack `tools`. The session takes one short
// turn. The turn ends without `model_error`; its SessionStarted has no tools and `tools_withheld`
// names the model; the pane's first line says `no tools`. With no such model installed the gate
// says so and skips.

import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { _electron as electron, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { daemonOf } from "../library/daemon_client";
import { scratchDir } from "../library/scratch_folders";

const REPO_ROOT = join(__dirname, "..", "..");
const SUBSTRATE = join(REPO_ROOT, "..", "substrate");
const TURN = "Reply with the one word: ok";
const PROGRAM = { encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 1024 * 1024 } as const;

interface Recorded {
  started: { tool_suite?: string[]; tools_withheld?: string } | null;
  returned: { reason?: string; detail?: string } | null;
}

type Vm = { get(id: number): { attach: { attachExisting(id: string): Promise<void> } } | null };

function python(code: string, ...args: string[]): string {
  return execFileSync("uv", ["run", "--project", SUBSTRATE, "python", "-c", code, ...args], {
    ...PROGRAM,
    cwd: REPO_ROOT,
  });
}

async function modelWithoutTools(): Promise<string | undefined> {
  const base = python(
    "from substrate_language_models.ollama.connection import ollama_base_url; print(ollama_base_url())",
  ).trim();
  const tags = await fetch(`${base}/api/tags`).catch(() => undefined);
  if (!tags?.ok) return undefined;
  const { models } = (await tags.json()) as { models: { name: string }[] };
  for (const { name } of models) {
    const answer = await fetch(`${base}/api/show`, {
      method: "POST",
      body: JSON.stringify({ model: name }),
    });
    if (!answer.ok) continue;
    const { capabilities = [] } = (await answer.json()) as { capabilities?: string[] };
    if (capabilities.includes("completion") && !capabilities.includes("tools")) return name;
  }
  return undefined;
}

async function check(win: Page, state: string, model: string): Promise<void> {
  const sessionId = (
    await daemonOf(win).post("/api/session", {
      driver: model,
      workspace: scratchDir("ollama-tools-withheld-"),
    })
  ).session_id as string;
  const turn = await daemonOf(win).call("POST", `/api/session/${sessionId}/turn`, { text: TURN });
  if (turn.status !== 200)
    throw new Error(
      `${model}: the turn of ${sessionId} returned ${turn.status} ${turn.text.slice(0, 300)}`,
    );
  const recorded = JSON.parse(
    python(
      "import sys, json; from substrate import read_record; events = list(read_record(sys.argv[1], resolve_blobs=True)); print(json.dumps({'started': next((e['payload'] for e in events if e['kind'] == 'SessionStarted'), None), 'returned': next((e['payload'] for e in events if e['kind'] == 'Returned'), None)}))",
      join(state, "sessions", sessionId, "record"),
    ),
  ) as Recorded;
  const { started, returned } = recorded;
  if (!started || !returned)
    throw new Error(`${model}: ${sessionId} recorded no turn: ${turn.text.slice(0, 300)}`);
  if (returned.reason === "model_error")
    throw new Error(
      `${model}: the turn of ${sessionId} ended in model_error: ${String(returned.detail).slice(0, 300)}`,
    );
  if (started.tool_suite?.length !== 0)
    throw new Error(`${model}: ${sessionId} has the tools ${JSON.stringify(started.tool_suite)}`);
  if (!started.tools_withheld?.includes(model))
    throw new Error(
      `${model}: ${sessionId} records tools_withheld ${JSON.stringify(started.tools_withheld)}`,
    );
  await win.evaluate(async (id) => {
    await (window as unknown as { __vm: Vm }).__vm.get(1)!.attach.attachExisting(id);
  }, sessionId);
  const line = win.locator("[data-session-start-line]", { hasText: "no tools" }).first();
  await line.waitFor({ state: "visible", timeout: 15_000 });
  console.log(
    `ollama_tools_withheld: ${model}, ${sessionId}: the turn returned (${returned.reason}); the pane reads ${JSON.stringify(await line.textContent())}`,
  );
}

async function main(): Promise<void> {
  const model = await modelWithoutTools();
  if (!model) {
    console.log(
      "ollama_tools_withheld: skipped, no installed Ollama model declares completion without tools",
    );
    console.log("ollama_tools_withheld: ok");
    process.exit(0);
  }
  const launch = launchArgs({ roster: "live" });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);
    await check(win, launch.state, model);
    console.log("ollama_tools_withheld: ok");
    code = 0;
  } catch (error) {
    console.error(`ollama_tools_withheld: FAIL — ${(error as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
