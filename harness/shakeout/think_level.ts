// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The /think reasoning levels end-to-end (sprint 15, over sprint 14): the command typed in the real
// input bar carries the single-knob state to the snapshot and the server's manifest.
//
// The window offers the levels the roster advertises for the pane's model (`/api/models`
// `reasoning_levels`), and the deterministic driver advertises none, so the relay in front of the
// daemon's socket adds `low` and `high` and the off switch to its roster entry; the PATCH and the
// manifest are the daemon's own.
//
// Steps: bind pane 1 (deterministic) and send one turn so the session opens; type "/think high" in
// [data-input-bar] and submit, then assert the snapshot reads reasoningEffort "high" with think
// null, and GET the session manifest to assert driver_params.reasoning_effort "high"; "/think off"
// reads think false and reasoningEffort null; "/think auto" reads both null; "/think turbo" shows a
// refusal row and leaves both fields unchanged.

import { _electron as electron } from "playwright";
import type { Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { waitForApp, waitForExpression } from "../library/window_reading";
import { daemonOf } from "../library/daemon_client";
import { pollUntil } from "../library/step_verdicts";
import { watchDaemon } from "../library/daemon_relay";

const SID = `window.__vm.get(1).snapshot().sessionId`;
const KNOB = `(() => { const s = window.__vm.get(1).snapshot(); return { think: s.think, reasoningEffort: s.reasoningEffort }; })()`;
type Knob = { think: boolean | null; reasoningEffort: string | null };

async function type(win: Page, text: string): Promise<void> {
  const bar = win.locator('[data-pane="1"] [data-input-bar]').first();
  await bar.click();
  await bar.fill(text);
  await win.keyboard.press("Enter");
}

async function turn(win: Page, text: string): Promise<void> {
  const before = await win.evaluate<number>(
    `window.__vm.get(1).snapshot().transcript.filter((r) => r.role === "model").length`,
  );
  await type(win, text);
  await waitForExpression(
    win,
    `window.__vm.get(1).snapshot().transcript.filter((r) => r.role === "model").length > ${before}`,
    { timeout: 20_000 },
  );
}

async function think(win: Page, arg: string, want: string): Promise<void> {
  await type(win, `/think ${arg}`);
  await waitForExpression(
    win,
    `(() => { const s = window.__vm.get(1).snapshot(); return ${want}; })()`,
    { timeout: 5_000 },
  ).catch(async () => {
    throw new Error(
      `after /think ${arg} the snapshot reads ${JSON.stringify(await win.evaluate<Knob>(KNOB))}, wanted ${want}`,
    );
  });
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const relay = watchDaemon(launch, "think_level");
  relay.stub({
    method: "GET",
    path: "/api/models",
    answer: async (_call, daemon) => {
      const answer = await daemon();
      const roster = JSON.parse(answer.body.toString("utf8")) as {
        reasoning_levels?: Record<string, unknown>;
      };
      roster.reasoning_levels = {
        ...(roster.reasoning_levels ?? {}),
        deterministic: { levels: ["low", "high"], default: null, can_disable: true },
      };
      return { ...answer, json: roster };
    },
  });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const seen: string[] = [];
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);
    await turn(win, "hello");

    await think(win, "high", `s.reasoningEffort === "high" && s.think === null`);
    const sid = await win.evaluate<string>(SID);
    await pollUntil(
      "the manifest's driver_params.reasoning_effort",
      5_000,
      async () =>
        (
          (await daemonOf(win).get(`/api/session/${sid}`)).driver_params as {
            reasoning_effort?: unknown;
          } | null
        )?.reasoning_effort,
      (level) => level === "high",
    ).catch(() => {
      throw new Error("/think high did not record reasoning_effort high in the server manifest");
    });
    seen.push("/think high set reasoningEffort high (snapshot and manifest), think null");

    await think(win, "off", `s.think === false && s.reasoningEffort === null`);
    seen.push("/think off set think false, reasoningEffort null");

    await think(win, "auto", `s.think === null && s.reasoningEffort === null`);
    seen.push("/think auto cleared both");

    const before = await win.evaluate<Knob>(KNOB);
    await type(win, "/think turbo");
    await waitForExpression(
      win,
      `window.__vm.get(1).snapshot().transcript.some((r) => /turbo/.test(r.text || "") && r.role !== "user")`,
      { timeout: 5_000 },
    ).catch(() => {
      throw new Error("/think turbo showed no refusal row");
    });
    const after = await win.evaluate<Knob>(KNOB);
    if (after.think !== before.think || after.reasoningEffort !== before.reasoningEffort)
      throw new Error(
        `/think turbo changed the knob from ${JSON.stringify(before)} to ${JSON.stringify(after)}`,
      );
    seen.push("/think turbo refused, knob unchanged");

    console.log(`think_level: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (e) {
    console.error(
      `think_level: FAIL — ${(e as Error).message}; passed: ${seen.join("; ") || "none"}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    relay.stop();
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
