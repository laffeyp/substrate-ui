// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The context window the built app records is the one the provider reports (sprints 735 to 738).
//
// It runs on the live roster, in `gates:electron`: one session on each of claude, codex and grok
// that `/api/models` lists with a live tree, and one on the roster's default model where that is
// Ollama's. Each session takes one short turn. Its SessionStarted is compared with what the gate
// reads from the provider itself: `/context` for claude, `codex debug models`, `grok agent stdio`
// and Ollama's `/api/show`. A provider that is not there is named and skipped.

import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { _electron as electron, type Page } from "playwright";
import { launchArgs } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { daemonOf } from "../library/daemon_client";
import { scratchDir } from "../library/scratch_folders";

const REPO_ROOT = join(__dirname, "..", "..");
const SUBSTRATE = join(REPO_ROOT, "..", "substrate");
const MOST_OUTPUT_TOKENS = 128_000;
const UNITS = { k: 1_000, m: 1_000_000 };
const TURN = "Reply with the one word: ok";
const PROGRAM = { encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 1024 * 1024 } as const;

interface Roster {
  cli_versions: Record<string, { source: string; unread?: string | null }>;
  ollama_cloud: string[];
  ollama_local: string[];
  default?: string;
}

interface Started {
  context_window?: number;
  context_window_source?: string;
  max_output_tokens?: number;
  driver_command?: string[];
}

interface Provider {
  name: string;
  source: string;
  window: (model: string) => number | Promise<number>;
}

function python(code: string, ...args: string[]): string {
  return execFileSync("uv", ["run", "--project", SUBSTRATE, "python", "-c", code, ...args], {
    ...PROGRAM,
    cwd: REPO_ROOT,
  });
}

function claudeWindow(model: string): number {
  const answer = execFileSync("claude", ["-p", "--model", model], {
    ...PROGRAM,
    cwd: scratchDir("context-window-claude-"),
    input: "/context",
  });
  const printed = /\*\*Tokens:\*\* \S+ \/ ([0-9.]+)([km])/.exec(answer);
  if (!printed)
    throw new Error(`claude: /context printed no context window: ${answer.slice(0, 300)}`);
  return Math.round(Number(printed[1]) * UNITS[printed[2] as keyof typeof UNITS]);
}

function codexWindow(model: string): number {
  const answer = JSON.parse(execFileSync("codex", ["debug", "models"], PROGRAM)) as {
    models: { slug: string; max_context_window: number }[];
  };
  const listed = answer.models.find((one) => one.slug === model);
  if (!listed) throw new Error(`codex: \`codex debug models\` does not list ${model}`);
  return listed.max_context_window;
}

function grokWindow(model: string): number {
  const asked = python(
    "import sys; from topologies.session.model_drivers.cli_catalog import GROK; sys.stdout.write(GROK.list_input.decode())",
  );
  const answer = execFileSync("grok", ["agent", "stdio"], { ...PROGRAM, input: asked });
  for (const line of answer.split("\n").filter((one) => one.startsWith("{"))) {
    const reply = JSON.parse(line) as {
      result?: {
        models?: {
          availableModels: { modelId: string; _meta?: { contextWindow?: number } }[];
        };
      };
    };
    const listed = reply.result?.models?.availableModels.find((one) => one.modelId === model);
    if (listed?._meta?.contextWindow) return listed._meta.contextWindow;
  }
  throw new Error(`grok: \`grok agent stdio\` gives no context window for ${model}`);
}

async function ollamaWindow(model: string): Promise<number> {
  const base = python(
    "from substrate_language_models.ollama.connection import ollama_base_url; print(ollama_base_url())",
  ).trim();
  const answer = await fetch(`${base}/api/show`, {
    method: "POST",
    body: JSON.stringify({ model }),
  });
  if (!answer.ok) throw new Error(`ollama: /api/show for ${model}: HTTP ${answer.status}`);
  const shown = (await answer.json()) as { model_info?: Record<string, unknown> };
  const found = Object.entries(shown.model_info ?? {}).find(([key]) =>
    key.endsWith(".context_length"),
  );
  if (!found) throw new Error(`ollama: /api/show for ${model} has no *.context_length`);
  return found[1] as number;
}

const DRIVERS: Provider[] = [
  { name: "claude", source: "reported", window: claudeWindow },
  { name: "codex", source: "listed", window: codexWindow },
  { name: "grok", source: "listed", window: grokWindow },
];

function modelOf(name: string, command: string[]): string {
  const at = command.findIndex((argument) => argument === "--model" || argument === "-m");
  const model = at === -1 ? undefined : command[at + 1];
  if (!model)
    throw new Error(`${name}: the session's command names no model: ${command.join(" ")}`);
  return model;
}

async function check(win: Page, state: string, driver: string, provider: Provider): Promise<void> {
  const sessionId = (
    await daemonOf(win).post("/api/session", {
      driver,
      workspace: scratchDir(`context-window-${provider.name}-`),
    })
  ).session_id as string;
  const turn = await daemonOf(win).call("POST", `/api/session/${sessionId}/turn`, { text: TURN });
  if (turn.status !== 200)
    throw new Error(
      `${provider.name}: the turn of ${sessionId} returned ${turn.status} ${turn.text.slice(0, 300)}`,
    );
  const started = JSON.parse(
    python(
      "import sys, json; from substrate import read_record; print(json.dumps(next((e['payload'] for e in read_record(sys.argv[1], resolve_blobs=True) if e['kind'] == 'SessionStarted'), None)))",
      join(state, "sessions", sessionId, "record"),
    ),
  ) as Started | null;
  if (!started)
    throw new Error(`${provider.name}: ${sessionId} did not open: ${turn.text.slice(0, 300)}`);
  const model =
    provider.name === "ollama" ? driver : modelOf(provider.name, started.driver_command ?? []);
  const window = await provider.window(model);
  const limit = Math.min(MOST_OUTPUT_TOKENS, Math.floor(window / 2));
  const recorded = `context_window ${started.context_window} (${started.context_window_source}), max_output_tokens ${started.max_output_tokens}`;
  const reported = `context_window ${window} (${provider.source}), max_output_tokens ${limit}`;
  if (recorded !== reported)
    throw new Error(
      `${provider.name} (${model}), session ${sessionId}: recorded ${recorded}; the provider gives ${reported}`,
    );
  console.log(
    `context_window_recorded: ${provider.name} (${model}, ${sessionId}): recorded ${recorded}; the provider gives ${reported}`,
  );
}

async function main(): Promise<void> {
  const launch = launchArgs({ roster: "live" });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    const roster = await daemonOf(win).json<Roster>("/api/models");
    for (const provider of DRIVERS) {
      const tree = roster.cli_versions[provider.name];
      if (tree?.source === "live") await check(win, launch.state, provider.name, provider);
      else
        console.log(
          `context_window_recorded: ${provider.name}: skipped, ${tree?.unread ?? "not installed"}`,
        );
    }
    const model = roster.default ?? "";
    if ([...roster.ollama_cloud, ...roster.ollama_local].includes(model))
      await check(win, launch.state, model, {
        name: "ollama",
        source: "reported",
        window: ollamaWindow,
      });
    else
      console.log(
        "context_window_recorded: ollama: skipped, the live roster's default is not an Ollama model",
      );
    console.log("context_window_recorded: ok");
    code = 0;
  } catch (error) {
    console.error(`context_window_recorded: FAIL — ${(error as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
