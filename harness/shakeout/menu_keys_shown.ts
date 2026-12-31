// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The menu shows each command's key, and Meta opens once by its item and by its key.
//
// Every item with an id has the accelerator of its entry in src/shared/commands.ts, but the two
// Escape items, which register none and write the key in their label. View ▸ Meta is
// clicked with Menu.getMenuItemById(...).click(). ⌘M is pressed in the window; a synthetic key does
// not reach the menu bar, so the press checks the window's own handler.

import { _electron as electron, type Page } from "playwright";
import { COMMANDS } from "../../src/shared/commands";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { clickMenuItem } from "../library/main_process_driving";
import { settled, waitForApp, windowSignals } from "../library/window_reading";

const META = '[data-vm-transcript-mount="reveal"]';
const COMMAND_OF_ITEM: Record<string, string> = { "menu-open-record": "open" };
const KEY_IN_LABEL: Partial<Record<string, string>> = {
  Escape: "[Esc]",
  "Shift+Escape": "[⇧Esc]",
};

interface Item {
  id: string;
  label: string;
  accelerator: string | null;
}

const metaMounts = (win: Page, wanted: number) =>
  win.waitForFunction(
    ([selector, count]) => document.querySelectorAll(selector as string).length === count,
    [META, wanted] as const,
    { timeout: 10_000 },
  );

function wrongKeys(items: Item[]): string[] {
  return items.flatMap(({ id, label, accelerator }) => {
    const commandId = COMMAND_OF_ITEM[id] ?? id.replace(/^menu-/, "");
    const command = COMMANDS.find((entry) => entry.id === commandId);
    if (!command) return [`${id}: no entry ${commandId} in COMMANDS`];
    const written = KEY_IN_LABEL[command.accelerator ?? ""];
    if (written && !label.endsWith(written)) return [`${id} reads ${label}, want ${written}`];
    const wanted = written ? null : command.accelerator;
    return wanted === accelerator ? [] : [`${id} has ${accelerator}, want ${wanted}`];
  });
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const seen: string[] = [];
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);

    const items = await app.evaluate(({ Menu }) => {
      const found: { id: string; label: string; accelerator: string | null }[] = [];
      const waiting = [...(Menu.getApplicationMenu()?.items ?? [])];
      for (let item = waiting.shift(); item; item = waiting.shift()) {
        if (item.id?.startsWith("menu-"))
          found.push({ id: item.id, label: item.label, accelerator: item.accelerator ?? null });
        waiting.push(...(item.submenu?.items ?? []));
      }
      return found;
    });
    if (!items.length) throw new Error("the menu has no item with an id");
    const wrong = wrongKeys(items);
    if (wrong.length) throw new Error(wrong.join(", "));
    seen.push(`${items.length} items show the key of their entry`);

    await bindPaneAsUser(win, "deterministic");
    await clickMenuItem(app, "menu-toggle-meta");
    await metaMounts(win, 1);
    await clickMenuItem(app, "menu-toggle-meta");
    await metaMounts(win, 0);
    seen.push("View ▸ Meta opens Meta");

    await settled(win);
    const before = (await windowSignals(win)).length;
    await win.keyboard.press("Meta+m");
    await metaMounts(win, 1);
    await settled(win);
    const changes = (await windowSignals(win))
      .slice(before)
      .filter((signal) => signal.name === "VIEW_CHANGED");
    if (changes.length !== 1)
      throw new Error(`⌘M gave ${changes.length} VIEW_CHANGED: ${JSON.stringify(changes)}`);
    seen.push("⌘M opens Meta once");

    console.log(`menu_keys_shown: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (error) {
    console.error(
      `menu_keys_shown: FAIL — ${(error as Error).message}; passed: ${seen.join("; ") || "none"}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
