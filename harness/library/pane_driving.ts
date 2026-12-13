// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { settled, waitForExpression } from "./window_reading";

const vm = (n: number) => `window.__vm.get(${n})`;

export async function firstTurn(win: Page, pane: number): Promise<void> {
  await win.locator("textarea[data-input-bar]").filter({ visible: true }).last().fill("hello");
  await win.keyboard.press("Enter");
  await waitForExpression(win, `!!${vm(pane)}?.snapshot().parkReason`, { timeout: 30_000 });
}

export async function openEditor(win: Page): Promise<void> {
  await win.keyboard.press("Meta+Shift+E");
  await win.locator("[data-editor-view]").first().waitFor({ state: "visible", timeout: 10_000 });
  await settled(win);
}

export async function leaveEditor(win: Page): Promise<void> {
  await win.keyboard.press("Meta+Shift+E");
  await win.locator("[data-editor-view]").first().waitFor({ state: "hidden", timeout: 10_000 });
  await settled(win);
}

export async function clickPane(win: Page, pane: number): Promise<void> {
  const box = await win.locator(`[data-pane="${pane}"]`).first().boundingBox();
  if (!box) throw new Error(`pane ${pane} has no box`);
  await win.mouse.click(box.x + Math.min(40, box.width / 2), box.y + Math.min(80, box.height / 2));
}

export async function focusPane(win: Page, pane: number): Promise<void> {
  await clickPane(win, pane);
  await waitForExpression(
    win,
    `window.__vm.activePaneId === ${pane} || document.querySelector('[data-pane="${pane}"][data-focused="1"]') !== null`,
    { timeout: 5_000 },
  ).catch(() => undefined);
  await settled(win);
}

/** Opens each folder on the path in the tree, then the file; waits for its tab to be active and its
 *  code to hold its first long line. */
export async function openFile(win: Page, root: string, rel: string): Promise<void> {
  const parts = rel.split("/");
  for (let i = 1; i < parts.length; i++) {
    const dir = parts.slice(0, i).join("/");
    const row = win.locator(`[data-tree-row="${dir}"]`).first();
    await row.waitFor({ state: "visible", timeout: 10_000 });
    if (
      !(await win
        .locator(`[data-tree-row^="${dir}/"]`)
        .first()
        .isVisible()
        .catch(() => false))
    )
      await row.click();
  }
  await win.locator(`[data-tree-row="${rel}"]`).first().click();
  const want = readFileSync(join(root, rel), "utf8")
    .split("\n")
    .find((l) => l.trim().length > 12)!
    .trim()
    .slice(0, 40);
  await win.waitForFunction(
    ([w, r]) => {
      const tab = document.querySelector(`[data-editor-tab="${r}"][data-active="1"]`);
      const text =
        document.querySelector("[data-editor-code]")?.shadowRoot?.querySelector(".cm-content")
          ?.textContent ?? "";
      return !!tab && text.includes(w);
    },
    [want, rel],
    { timeout: 15_000 },
  );
}

/** Choose the editor's key binding in the settings dialog (⌘,), as a person does (sprint 427:
 *  standard is the default; vim and nano are options), and wait for the code to take it. */
export async function chooseKeyLayout(
  win: Page,
  binding: "standard" | "vim" | "nano",
): Promise<void> {
  await win.keyboard.press("Meta+,");
  await win.locator(`[data-setting-binding="${binding}"]`).first().click();
  await win.keyboard.press("Escape");
  await win.waitForFunction(
    (b) => document.querySelector("[data-editor-code]")?.getAttribute("data-binding") === b,
    binding,
    { timeout: 10_000 },
  );
}
