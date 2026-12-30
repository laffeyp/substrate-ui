// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The picker shows each provider's models as its program lists them, and a provider whose list
// could not be read with its reason (sprint 730).
//
// Two scripts in a directory of the gate's own, first on the daemon's PATH: `codex`, whose
// `debug models` prints tests/fixtures/model_lists/codex-debug-models-2026-12-29.json, and `grok`,
// whose `agent stdio` (the model list) writes a line to standard error and exits 1.
// SUBSTRATE_CLI_ADAPTERS names codex and grok and SHELL is /usr/bin/true, as in
// cli_login_on_refusal.ts, so no real CLI runs.
//
// Steps: pane 1's picker, the cli agents group, the codex row's arrow. The model column then
// holds, in order: codex, the fixture's models with visibility "list" by priority, grok, and the
// reason grok's list could not be read.

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron } from "playwright";
import { launchArgs } from "../library/launch";
import { scratchDir } from "../library/scratch_folders";
import { firstVisible, waitForApp } from "../library/window_reading";

const REPO_ROOT = join(__dirname, "..", "..");
const FIXTURE = join(
  REPO_ROOT,
  "tests",
  "fixtures",
  "model_lists",
  "codex-debug-models-2026-12-29.json",
);
const GROK_SAYS = "grok: not signed in";

interface CodexModel {
  display_name: string;
  visibility: string;
  priority: number;
}

function standIns(): string {
  const bin = scratchDir("model-lists-bin-");
  if (!existsSync(FIXTURE)) throw new Error(`the recorded list ${FIXTURE} is missing`);
  const cat = spawnSync("/bin/sh", ["-c", "command -v cat"], { encoding: "utf8" }).stdout.trim();
  writeFileSync(
    join(bin, "codex"),
    [
      "#!/bin/sh",
      `if [ "$1" = debug ] && [ "$2" = models ]; then exec '${cat}' '${FIXTURE}'; fi`,
      "exit 1",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(bin, "grok"),
    ["#!/bin/sh", `echo "${GROK_SAYS}" >&2`, "exit 1", ""].join("\n"),
  );
  chmodSync(join(bin, "codex"), 0o755);
  chmodSync(join(bin, "grok"), 0o755);
  return bin;
}

function listedInOrder(): string[] {
  const answer = JSON.parse(readFileSync(FIXTURE, "utf8")) as { models: CodexModel[] };
  return answer.models
    .filter((model) => model.visibility === "list")
    .sort((left, right) => left.priority - right.priority)
    .map((model) => model.display_name.toLowerCase());
}

async function main(): Promise<void> {
  const bin = standIns();
  const launch = launchArgs({ plantsBreaks: true });
  launch.options.env.PATH = `${bin}:${process.env.PATH ?? ""}`;
  launch.options.env.SHELL = "/usr/bin/true";
  launch.options.env.SUBSTRATE_CLI_ADAPTERS = "codex,grok";
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    const input = firstVisible(win, "input[data-ws-input]");
    await input.waitFor({ timeout: 15_000 });
    await input.click();
    await win.keyboard.press("Enter");
    await firstVisible(win, '[data-model-half][data-armed="1"]').waitFor({ timeout: 15_000 });
    const codex = win.locator('[data-model-row="codex"]').first();
    if (!(await codex.isVisible()))
      await firstVisible(win, '[data-model-row="cli agents"] > span:last-child').click();
    await codex.locator("> span:first-child").click();

    const reason = `grok agent stdio exited 1: ${GROK_SAYS}`;
    const want = ["cli agents", "codex", ...listedInOrder(), "grok", reason];
    await win
      .locator(`[data-model-row="${reason}"]`)
      .first()
      .waitFor({ timeout: 15_000 })
      .catch(() => {
        throw new Error("the unread provider's reason did not draw");
      });
    const got = await win
      .locator("[data-model-half] [data-model-row]")
      .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-model-row") ?? ""));
    const drawn = got.slice(got.indexOf("cli agents"), got.indexOf(reason) + 1);
    if (drawn.join("\n") !== want.join("\n"))
      throw new Error(`model rows:\n  ${got.join("\n  ")}\nwant:\n  ${want.join("\n  ")}`);
    console.log(
      `model_lists_in_picker: ok — codex's ${want.length - 4} listed models in the list's order, and grok with its reason`,
    );
    code = 0;
  } catch (err) {
    console.error(`model_lists_in_picker: FAIL — ${(err as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
