// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A CLI driver's sign-in, written as it goes (sprint 370): CLI_STATUS_CHECKED, CLI_LOGIN_PROMPTED,
// CLI_LOGIN_FINISHED. The gate answers every CLI call itself, so no real CLI runs and the box's
// sign-ins do not matter. The answers are stubs on the daemon relay's socket
// (library/daemon_relay.ts `watchDaemon`, sprint 704): since cards 681 to 691 the window host makes
// these requests, so a page route never fired.
//   /api/models lists a fixture CLI, `codex`, as one whose login the card hosts;
//   its status answers not signed in, then signed in after the first login, then not;
//   pty/start answers a pty id; the stream sends one line and an exit, twice, then lines only;
//   pty/close answers ok.
// Steps: pane 1's picker, the sandbox row, the codex row (the status check, not signed in: the
// card), guidance, length, tone; the pane binds and draws the card, whose flow ends signed in;
// retry, which ends failed; retry, then cancel while it waits (dismissed).
// window-1.jsonl then holds, for codex: CLI_STATUS_CHECKED authed false, CLI_LOGIN_PROMPTED pane 1
// because status_check (sprint 725),
// then CLI_LOGIN_FINISHED signed_in, failed, dismissed, all in pane 1's context.

import { _electron as electron } from "playwright";
import {
  CliLoginFinishedOutcome,
  CliLoginPromptedBecause,
  Signal,
} from "../../src/renderer/vocabulary/signals.gen";
import { launchArgs } from "../library/launch";
import { settled, waitForApp, firstVisible } from "../library/window_reading";
import { windowRecords } from "../library/trace_reading";
import { watchDaemon } from "../library/daemon_relay";

const CLI = "codex";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

async function main(): Promise<void> {
  const launch = launchArgs();
  const relay = watchDaemon(launch, "cli_login_signals");
  let statusCalls = 0;
  let streams = 0;
  relay.stub({
    path: "/api/models",
    answer: async (_call, daemon) => {
      const res = await daemon();
      const v = JSON.parse(res.body.toString("utf8")) as Record<string, unknown>;
      const cli = Array.isArray(v.cli) ? (v.cli as string[]) : [];
      const login = Array.isArray(v.cli_login_supported) ? (v.cli_login_supported as string[]) : [];
      const models = Array.isArray(v.models) ? (v.models as string[]) : [];
      return {
        ...res,
        json: {
          ...v,
          cli: cli.includes(CLI) ? cli : [...cli, CLI],
          cli_login_supported: login.includes(CLI) ? login : [...login, CLI],
          models: models.includes(CLI) ? models : [...models, CLI],
        },
      };
    },
  });
  relay.stub({
    path: `/api/cli/${CLI}/status`,
    answer: () => {
      statusCalls += 1;
      return { json: { authed: statusCalls === 2, raw: "fixture" } };
    },
  });
  relay.stub({
    path: `/api/cli/${CLI}/pty/start`,
    answer: () => ({ json: { sid: `fx${streams + 1}` } }),
  });
  relay.stub({
    path: new RegExp(`^/api/cli/${CLI}/pty/close/`),
    answer: () => ({ json: { ok: true } }),
  });
  relay.stub({
    path: new RegExp(`^/api/cli/${CLI}/pty/stream/`),
    answer: () => {
      streams += 1;
      const line = `data: ${b64("open https://example.com/device to sign in\r\n")}\n\n`;
      const body = streams <= 2 ? line + `event: exit\ndata: {"exit_code":0}\n\n` : line;
      return {
        status: 200,
        headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
        body,
        stream: true,
      };
    },
  });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await win.reload();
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

    const card = win.getByText("login inside substrate").first();
    await card.waitFor({ timeout: 15_000 }).catch(() => {
      throw new Error("the sign-in card did not draw");
    });
    const ended = (n: number) =>
      win
        .waitForFunction(
          (arg) =>
            ((window as any).__vmSignals ?? []).filter((s: { name: string }) => s.name === arg.tag)
              .length >= arg.want,
          { want: n, tag: String(Signal.CLI_LOGIN_FINISHED) },
          { timeout: 15_000 },
        )
        .catch(() => {
          throw new Error(
            `the card's flow did not end a ${n === 1 ? "first" : n === 2 ? "second" : "third"} time`,
          );
        });
    await ended(1);
    await firstVisible(win, "button:has-text('retry')").click();
    await ended(2);
    await firstVisible(win, "button:has-text('retry')").click();
    await firstVisible(win, "button:has-text('cancel')").waitFor({ timeout: 10_000 });
    await settled(win);
    await firstVisible(win, "button:has-text('cancel')").click();
    await ended(3);

    await app.close();
    const names = new Set<string>([
      Signal.CLI_STATUS_CHECKED,
      Signal.CLI_LOGIN_PROMPTED,
      Signal.CLI_LOGIN_FINISHED,
    ]);
    const got = windowRecords(launch).filter((r) => names.has(r.name) && r.payload.driver === CLI);
    const lines = got.map(
      (r) =>
        `${r.name} pane=${String(r.pane_id)} ${Object.entries(r.payload)
          .map(([k, v]) => `${k}=${String(v)}`)
          .join(" ")}`,
    );
    const want = [
      `${Signal.CLI_STATUS_CHECKED} pane=1 driver=${CLI} authed=false`,
      `${Signal.CLI_LOGIN_PROMPTED} pane=1 pane_id=1 driver=${CLI} because=${CliLoginPromptedBecause.STATUS_CHECK}`,
      `${Signal.CLI_LOGIN_FINISHED} pane=1 pane_id=1 driver=${CLI} outcome=${CliLoginFinishedOutcome.SIGNED_IN}`,
      `${Signal.CLI_LOGIN_FINISHED} pane=1 pane_id=1 driver=${CLI} outcome=${CliLoginFinishedOutcome.FAILED}`,
      `${Signal.CLI_LOGIN_FINISHED} pane=1 pane_id=1 driver=${CLI} outcome=${CliLoginFinishedOutcome.DISMISSED}`,
    ];
    if (lines.join("\n") !== want.join("\n"))
      throw new Error(
        `records in window-1.jsonl:\n  ${lines.join("\n  ") || "none"}\nwant:\n  ${want.join("\n  ")}`,
      );
    console.log(
      `cli_login_signals: ok — ${want.length} records in order: the status check, the card, then signed in, failed and dismissed`,
    );
    code = 0;
  } catch (e) {
    console.error(`cli_login_signals: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    relay.stop();
    launch.cleanup();
  }
  process.exit(code);
}

main();
