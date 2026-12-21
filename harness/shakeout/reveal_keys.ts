// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The reveal keys move the live settings store end-to-end (speed keys, sprint 06; expand key,
// sprint 08).
//
// Steps: bind pane 1 (deterministic) and run one turn; ⌘]/⌘[ raise and lower revealRate by 10;
// ⌘⇧]/⌘⇧[ raise and lower revealRateThinking by 10 with revealRate unchanged; ⌘[ at the floor holds
// revealRate at 0; in the editor (⌘⇧E) the brackets are inert; a lone thinking row is injected and
// ⌘T flips thinkingOpen and opens its <details>, ⌘T again closes it.

import { _electron as electron, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp, waitForExpression, numberInPage } from "../library/window_reading";
import { pressSettled } from "../library/pane_driving";

const RATE = `globalThis.__substrateSettings.getSnapshot().revealRate`;
const RATE_T = `globalThis.__substrateSettings.getSnapshot().revealRateThinking`;
const OPEN = `globalThis.__substrateSettings.getSnapshot().thinkingOpen`;
const EDITOR_SHOWN = `Array.from(document.querySelectorAll("[data-editor-view]")).some((e) => e.offsetParent !== null)`;
const DETAILS = `Array.from(document.querySelectorAll('[data-vm-transcript-mount="terminal"] details')).find((e) => e.offsetParent !== null)`;
const DETAILS_OPEN = `(() => { const d = ${DETAILS}; return d ? d.open : null; })()`;

const flag = (win: Page, expr: string): Promise<boolean | null> =>
  win.evaluate<boolean | null>(expr);

async function speedKeys(win: Page): Promise<string> {
  const r0 = await numberInPage(win, RATE);
  await pressSettled(win, "Meta+]");
  if ((await numberInPage(win, RATE)) !== r0 + 10)
    throw new Error(
      `⌘] left revealRate at ${await numberInPage(win, RATE)}, expected ${r0 + 10} (BracketRight did not register)`,
    );
  await pressSettled(win, "Meta+[");
  if ((await numberInPage(win, RATE)) !== r0)
    throw new Error(
      `⌘[ left revealRate at ${await numberInPage(win, RATE)}, expected ${r0} (BracketLeft did not register)`,
    );
  return `⌘]/⌘[ moved revealRate ${r0}→${r0 + 10}→${r0}`;
}

async function thinkingChannel(win: Page): Promise<string> {
  const t0 = await numberInPage(win, RATE_T);
  const rHold = await numberInPage(win, RATE);
  await pressSettled(win, "Meta+Shift+]");
  if ((await numberInPage(win, RATE_T)) !== t0 + 10)
    throw new Error(
      `⌘⇧] left revealRateThinking at ${await numberInPage(win, RATE_T)}, expected ${t0 + 10} (shifted BracketRight did not register)`,
    );
  if ((await numberInPage(win, RATE)) !== rHold)
    throw new Error(`⌘⇧] moved revealRate to ${await numberInPage(win, RATE)}, expected ${rHold}`);
  await pressSettled(win, "Meta+Shift+[");
  if ((await numberInPage(win, RATE_T)) !== t0)
    throw new Error(
      `⌘⇧[ left revealRateThinking at ${await numberInPage(win, RATE_T)}, expected ${t0} (shifted BracketLeft did not register)`,
    );
  return `⌘⇧]/⌘⇧[ moved revealRateThinking ${t0}→${t0 + 10}→${t0}, revealRate held at ${rHold}`;
}

async function clampFloor(win: Page): Promise<string> {
  for (let i = 0; i < 25 && (await numberInPage(win, RATE)) > 0; i++)
    await pressSettled(win, "Meta+[");
  if ((await numberInPage(win, RATE)) !== 0)
    throw new Error(`revealRate did not reach the floor: ${await numberInPage(win, RATE)}`);
  await pressSettled(win, "Meta+[");
  if ((await numberInPage(win, RATE)) !== 0)
    throw new Error(
      `⌘[ at the floor drove revealRate to ${await numberInPage(win, RATE)}, expected 0`,
    );
  return "⌘[ clamps revealRate at 0";
}

async function editorInert(win: Page): Promise<string> {
  await pressSettled(win, "Meta+Shift+E");
  await waitForExpression(win, EDITOR_SHOWN, { timeout: 15_000 });
  const rEditor = await numberInPage(win, RATE);
  await pressSettled(win, "Meta+]");
  await pressSettled(win, "Meta+[");
  if ((await numberInPage(win, RATE)) !== rEditor)
    throw new Error(
      `the brackets moved revealRate in the editor to ${await numberInPage(win, RATE)}, expected ${rEditor}`,
    );
  await pressSettled(win, "Meta+Shift+E");
  await waitForExpression(win, `!(${EDITOR_SHOWN})`, { timeout: 15_000 });
  return "the editor owns the brackets (revealRate inert)";
}

async function expandKey(win: Page): Promise<string> {
  await win.evaluate(
    `(() => { const c = window.__vm.get(1); c.fold.handleEnvelope(c.snapshot().sessionId, { seq: 900001, kind: "ModelThinking", payload: { turn_index: 0, step: 0, chunk: "deterministic thinking for the reveal-keys gate" } }); })()`,
  );
  await waitForExpression(win, `!!(${DETAILS})`, { timeout: 15_000 });
  await settled(win);
  if ((await flag(win, OPEN)) !== false)
    throw new Error(`thinkingOpen was ${await flag(win, OPEN)} before ⌘T, expected false`);
  if ((await flag(win, DETAILS_OPEN)) !== false)
    throw new Error("the thinking row's <details> was open before ⌘T");
  await pressSettled(win, "Meta+t");
  if ((await flag(win, OPEN)) !== true)
    throw new Error(`⌘T left thinkingOpen ${await flag(win, OPEN)}, expected true`);
  if ((await flag(win, DETAILS_OPEN)) !== true)
    throw new Error("⌘T did not open the thinking row's <details>");
  await pressSettled(win, "Meta+t");
  if ((await flag(win, OPEN)) !== false)
    throw new Error(`a second ⌘T left thinkingOpen ${await flag(win, OPEN)}, expected false`);
  if ((await flag(win, DETAILS_OPEN)) !== false)
    throw new Error("a second ⌘T did not close the thinking row's <details>");
  return "⌘T toggles thinkingOpen and the thinking row's <details>";
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const seen: string[] = [];
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);
    await win.locator("textarea[data-input-bar]").filter({ visible: true }).first().fill("hello");
    await win.keyboard.press("Enter");
    await waitForExpression(win, `!!window.__vm.get(1).snapshot().parkReason`, { timeout: 30_000 });
    seen.push(await speedKeys(win));
    seen.push(await thinkingChannel(win));
    seen.push(await clampFloor(win));
    seen.push(await editorInert(win));
    seen.push(await expandKey(win));
    console.log(`reveal_keys: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (e) {
    console.error(
      `reveal_keys: FAIL — ${(e as Error).message}; passed: ${seen.join("; ") || "none"}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
