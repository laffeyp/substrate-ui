// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// ⌘1 … ⌘8 focus the panes, and Assays opens on ⇧⌘A.
//
// Three panes, each with a session, made so that the order they were made in is not the order they
// are drawn in: ⌘⇧D splits pane 1 down (pane 2), then ⌘D splits pane 1 right (pane 3). Drawn top to
// bottom, then left to right, they are 1, 3, 2. From pane 1, ⌘2 focuses pane 3 and typed text
// lands in its input bar; ⌘3 does the same for pane 2. ⌘5 names no pane and changes nothing. Go ▸
// Pane 1 … 3 are enabled and Pane 4 … 8 disabled, and a click on Go ▸ Pane 2 focuses pane 3. A
// fourth pane, split and left at its picker, is drawn third; ⌘3 puts the cursor in its path box,
// from the panes and from the editor. Each of these moves is recorded as PANE_FOCUSED with cause
// key, the menu click's among them. ⇧⌘A opens Assays and ⇧⌘A again closes it.

import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { clickMenuItem, setContentSize } from "../library/main_process_driving";
import { firstTurn, focusPane, openEditor } from "../library/pane_driving";
import { settled, waitForApp, windowSignals } from "../library/window_reading";

const PANES = [1, 2, 3, 4, 5, 6, 7, 8];
const FOCUSED_BY_KEY = [3, 2, 3, 1, 4, 1, 4];

interface Shown {
  lit: string[];
  cursor: string | null;
  texts: Record<string, string>;
  assays: boolean;
}

const shown = (win: Page): Promise<Shown> =>
  win.evaluate(() => {
    const panes = Array.from(document.querySelectorAll<HTMLElement>("[data-pane]"));
    const focused = document.activeElement;
    return {
      lit: panes
        .filter((pane) => getComputedStyle(pane).opacity === "1")
        .map((pane) => pane.dataset.pane ?? ""),
      cursor: focused instanceof HTMLTextAreaElement ? (focused.dataset.inputPane ?? null) : null,
      texts: Object.fromEntries(
        panes.map((pane) => [
          pane.dataset.pane ?? "",
          pane.querySelector<HTMLTextAreaElement>("textarea[data-input-bar]")?.value ?? "",
        ]),
      ),
      assays: !!document.querySelector("[data-assays-empty]"),
    };
  });

async function focuses(win: Page, number: number, pane: number, typed: string): Promise<void> {
  await win.keyboard.press(`Meta+${number}`);
  await win
    .waitForFunction(
      (wanted) => (document.activeElement as HTMLElement | null)?.dataset.inputPane === wanted,
      String(pane),
      { timeout: 10_000 },
    )
    .catch(async () => {
      throw new Error(`⌘${number}, want pane ${pane}, left ${JSON.stringify(await shown(win))}`);
    });
  await win.keyboard.type(typed);
  await settled(win);
  const got = await shown(win);
  if (String(got.lit) !== String(pane) || got.texts[pane] !== typed)
    throw new Error(`after ⌘${number} and typing ${typed}: ${JSON.stringify(got)}`);
}

async function enabledItems(app: ElectronApplication, wanted: boolean[]): Promise<void> {
  let got: (boolean | null)[] = [];
  for (let tick = 0; tick < 100; tick++) {
    got = await app.evaluate(
      ({ Menu }, panes) =>
        panes.map(
          (pane) =>
            Menu.getApplicationMenu()?.getMenuItemById(`menu-pane-${pane}`)?.enabled ?? null,
        ),
      PANES,
    );
    if (String(got) === String(wanted)) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`Go ▸ Pane 1 … 8 are enabled ${String(got)}, want ${String(wanted)}`);
}

async function focusesPicker(
  win: Page,
  number: number,
  pane: number,
  typed: string,
): Promise<void> {
  await win.keyboard.press(`Meta+${number}`);
  const path = win.locator(`input[data-ws-input="${pane}"]`);
  await win
    .waitForFunction(
      (wanted) => (document.activeElement as HTMLElement | null)?.dataset.wsInput === wanted,
      String(pane),
      { timeout: 10_000 },
    )
    .catch(async () => {
      throw new Error(
        `⌘${number}, want pane ${pane}'s path box, left ${JSON.stringify(await shown(win))}`,
      );
    });
  const earlier = await path.inputValue();
  await win.keyboard.type(typed);
  await settled(win);
  const got = await shown(win);
  const held = await path.inputValue();
  if (String(got.lit) !== String(pane) || held !== earlier + typed)
    throw new Error(`after ⌘${number} the path box holds ${held}: ${JSON.stringify(got)}`);
}

async function splitAndBind(win: Page, key: string, pane: number): Promise<void> {
  await win.keyboard.press(key);
  await win.locator(`[data-pane="${pane}"] input[data-ws-input]`).waitFor({ timeout: 10_000 });
  await bindPaneAsUser(win, "deterministic");
  await win
    .locator(`textarea[data-input-pane="${pane}"]`)
    .waitFor({ state: "visible", timeout: 15_000 });
  await settled(win);
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const seen: string[] = [];
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await setContentSize(app);

    await bindPaneAsUser(win, "deterministic");
    await firstTurn(win, 1);
    await splitAndBind(win, "Meta+Shift+D", 2);
    await focusPane(win, 1);
    await splitAndBind(win, "Meta+d", 3);
    await focusPane(win, 1);

    await focuses(win, 2, 3, "two");
    seen.push("⌘2 focuses the pane drawn second and its input bar takes typed text");
    await focuses(win, 3, 2, "three");
    seen.push("⌘3 focuses the pane drawn third");

    const before = JSON.stringify(await shown(win));
    await win.keyboard.press("Meta+5");
    await settled(win);
    const after = JSON.stringify(await shown(win));
    if (after !== before) throw new Error(`⌘5 changed ${before} to ${after}`);
    seen.push("⌘5 changes nothing");

    await enabledItems(
      app,
      PANES.map((pane) => pane <= 3),
    );
    seen.push("Go ▸ Pane 1 … 3 are enabled and Pane 4 … 8 disabled");

    await clickMenuItem(app, "menu-pane-2");
    await win.waitForFunction(
      () => (document.activeElement as HTMLElement | null)?.dataset.inputPane === "3",
      undefined,
      { timeout: 10_000 },
    );
    const clicked = await shown(win);
    if (String(clicked.lit) !== "3") throw new Error(`Go ▸ Pane 2 left ${JSON.stringify(clicked)}`);
    seen.push("Go ▸ Pane 2 focuses the pane drawn second");

    await win.keyboard.press("Meta+d");
    await win.locator('[data-pane="4"] input[data-ws-input]').waitFor({ timeout: 10_000 });
    await focuses(win, 1, 1, "one");
    await focusesPicker(win, 3, 4, "elsewhere");
    seen.push("⌘3 onto a pane with no session puts typed text in its path box");

    await win.keyboard.press("Meta+1");
    await settled(win);
    await openEditor(win);
    await focusesPicker(win, 3, 4, "again");
    seen.push("and does so from the editor, which gives way to the panes");

    const assays = win.locator("[data-assays-empty]");
    await win.keyboard.press("Meta+Shift+A");
    await assays.waitFor({ timeout: 10_000 });
    await win.keyboard.press("Meta+Shift+A");
    await assays.waitFor({ state: "detached", timeout: 10_000 });
    seen.push("⇧⌘A opens Assays and ⇧⌘A again closes it");

    const byKey = (await windowSignals(win))
      .filter((signal) => signal.name === "PANE_FOCUSED" && signal.payload?.cause === "key")
      .map((signal) => signal.payload?.pane_id);
    if (String(byKey) !== String(FOCUSED_BY_KEY))
      throw new Error(`PANE_FOCUSED key names panes [${String(byKey)}]`);
    seen.push("each move by key is recorded as PANE_FOCUSED key");

    console.log(`pane_keys: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (error) {
    console.error(
      `pane_keys: FAIL — ${(error as Error).message}; passed: ${seen.join("; ") || "none"}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
