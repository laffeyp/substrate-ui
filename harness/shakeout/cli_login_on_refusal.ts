// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A CLI agent that refuses a turn for want of a sign-in opens the sign-in card (sprint 725).
//
// The CLI: a script named `grok` in a directory of the gate's own, first on the daemon's PATH.
// `whoami` prints "Logged in" and exits 0, as cursor-agent's status did on 2026-12-29 with a stale
// login; `agent` (the model list) prints nothing; `login` runs tests/fixtures/fake_cli.py (mode
// echo); any other call, a turn, prints cursor-agent's refusal and exits 1, since no grok refusal
// is recorded. SUBSTRATE_CLI_ADAPTERS names grok alone and SHELL is /usr/bin/true, as in
// signin_load.ts, so no real CLI runs.
//
// Steps: pane 1's picker, the sandbox row, the grok row (the status check answers signed
// in: no card), guidance, length, tone; send "hello". The turn returns with a model error; the
// pane then draws the sign-in card.
// window-1.jsonl then holds, for grok in pane 1: CLI_STATUS_CHECKED authed=true, then
// CLI_LOGIN_PROMPTED because=refused, once.

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron } from "playwright";
import { CliLoginPromptedBecause, Signal } from "../../src/renderer/vocabulary/signals.gen";
import { launchArgs } from "../library/launch";
import { scratchDir } from "../library/scratch_folders";
import { firstVisible, waitForApp } from "../library/window_reading";
import { windowRecords } from "../library/trace_reading";

const CLI = "grok";
const REFUSAL =
  "Error: Authentication required. Please run 'agent login' first, or set CURSOR_API_KEY environment variable.";
const REPO_ROOT = join(__dirname, "..", "..");

function standIn(): string {
  const bin = scratchDir("refusal-bin-");
  const python = spawnSync("/bin/sh", ["-c", "command -v python3"], {
    encoding: "utf8",
  }).stdout.trim();
  if (!python) throw new Error("no python3 on PATH for the scripted CLI");
  const script = join(REPO_ROOT, "tests", "fixtures", "fake_cli.py");
  if (!existsSync(script)) throw new Error(`the scripted child ${script} is missing`);
  writeFileSync(
    join(bin, CLI),
    [
      "#!/bin/sh",
      `if [ "$1" = whoami ]; then echo "Logged in"; exit 0; fi`,
      `if [ "$1" = agent ]; then exit 0; fi`,
      `if [ "$1" = login ]; then exec '${python}' '${script}' echo; fi`,
      `echo "${REFUSAL}" >&2`,
      "exit 1",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, CLI), 0o755);
  return bin;
}

async function main(): Promise<void> {
  const bin = standIn();
  const launch = launchArgs({ plantsBreaks: true });
  launch.options.env.PATH = `${bin}:${process.env.PATH ?? ""}`;
  launch.options.env.SHELL = "/usr/bin/true";
  launch.options.env.SUBSTRATE_CLI_ADAPTERS = CLI;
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
    const row = win.locator(`[data-model-row="${CLI}"] > span:last-child`).first();
    if (!(await row.isVisible()))
      await firstVisible(win, '[data-model-row="cli agents"] > span:last-child').click();
    await row.click();
    await firstVisible(win, '[data-guidance-row="auto"]').click();
    await firstVisible(win, '[data-length-row="normal"]').click();
    await firstVisible(win, '[data-tone-row="neutral"]').click();

    const bar = firstVisible(win, "textarea[data-input-bar]");
    await bar.waitFor({ timeout: 20_000 });
    await bar.fill("hello");
    await win.keyboard.press("Enter");
    await win
      .getByText("Authentication required")
      .first()
      .waitFor({ timeout: 60_000 })
      .catch(() => {
        throw new Error("the refused turn's model error did not draw");
      });
    await win
      .getByText("login inside substrate")
      .first()
      .waitFor({ timeout: 15_000 })
      .catch(() => {
        throw new Error("the sign-in card did not draw after the refused turn");
      });

    await app.close();
    const names = new Set<string>([Signal.CLI_STATUS_CHECKED, Signal.CLI_LOGIN_PROMPTED]);
    const got = windowRecords(launch).filter(
      (record) => names.has(record.name) && record.payload.driver === CLI,
    );
    const lines = got.map(
      (record) =>
        `${record.name} pane=${String(record.pane_id)} ${Object.entries(record.payload)
          .map(([key, value]) => `${key}=${String(value)}`)
          .join(" ")}`,
    );
    const want = [
      `${Signal.CLI_STATUS_CHECKED} pane=1 driver=${CLI} authed=true`,
      `${Signal.CLI_LOGIN_PROMPTED} pane=1 pane_id=1 driver=${CLI} because=${CliLoginPromptedBecause.REFUSED}`,
    ];
    if (lines.join("\n") !== want.join("\n"))
      throw new Error(
        `records in window-1.jsonl:\n  ${lines.join("\n  ") || "none"}\nwant:\n  ${want.join("\n  ")}`,
      );
    console.log(
      "cli_login_on_refusal: ok — the status check said signed in, the turn was refused, and the sign-in card drew once",
    );
    code = 0;
  } catch (err) {
    console.error(`cli_login_on_refusal: FAIL — ${(err as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
