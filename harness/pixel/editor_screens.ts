// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Page } from "playwright";
import { daemonOf } from "../library/daemon_client";
import { settled, untilSettled } from "../library/window_reading";

export const EDITOR_SCREENS = [
  "editor-tree",
  "editor-inspector",
  "editor-search",
  "editor-open-tab",
  "editor-activity-tab",
  "editor-followed-edit",
  "editor-markdown",
  "editor-two-groups",
] as const;
export type EditorScreen = (typeof EDITOR_SCREENS)[number];

const FILE_TIME = new Date("2026-01-02T03:04:05Z");

const CART = `export const taxRate = 0.2;

export function price(cents: number): number {
  return cents / 100;
}

export function total(items: number[]): number {
  let sum = 0;
  for (const item of items) sum += price(item);
  return sum * (1 + taxRate);
}

export class Cart {
  items: number[] = [];
  add(cents: number): void {
    this.items.push(cents);
  }
}
`;

const FILES: Record<string, string> = {
  "src/cart.ts": CART,
  "src/other.ts": "export const label = 'other';\nexport const price = 3;\n",
  "docs/notes.txt":
    "The price of a cart is the sum of its items.\nA second line about the total.\n",
  "README.md":
    "# Pixel workspace\n\nA small cart with a `price` and a `total`.\n\n- the cart: [cart](src/cart.ts)\n- the notes: [notes](docs/notes.txt)\n\n## Use\n\nCall `total` on a list of prices.\n",
};

const EDIT_SEARCH = "  return cents / 100;";
const EDIT_REPLACE = "  return Math.round(cents) / 100;";

export function prepareWorkspace(folder: string): void {
  for (const [name, text] of Object.entries(FILES)) {
    const path = join(folder, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    utimesSync(path, FILE_TIME, FILE_TIME);
  }
}

const codeLines = (win: Page): Promise<string[]> =>
  win.evaluate(
    `(() => { var host = document.querySelector("[data-editor-code]"); var root = host && host.shadowRoot; return root ? Array.from(root.querySelectorAll(".cm-line")).map(function (line) { return line.textContent; }) : []; })()`,
  );

async function showFile(win: Page, row: string, firstLine: string): Promise<void> {
  await win.locator(`[data-tree-row="${row}"]`).first().click();
  await untilSettled(
    win,
    `${row} shown`,
    () => codeLines(win),
    (lines) => lines[0] === firstLine,
  );
}

async function baseRead(win: Page): Promise<void> {
  await untilSettled(
    win,
    "the base read",
    () =>
      win.evaluate(() => {
        const section = document.querySelector('[data-inspector-section="changes in this file"]');
        return section ? (section.textContent ?? "") : "absent";
      }),
    (text) => text === "absent" || /vs \w+/.test(text),
  );
}

async function leftTab(win: Page, tab: string): Promise<void> {
  await win.locator(`[data-editor-left-tab="${tab}"]`).first().click();
  await settled(win);
}

async function runScriptedTurn(win: Page): Promise<void> {
  const sessionId = await win.evaluate(
    () =>
      (
        window as unknown as { __vm: { get(n: number): { snapshot(): { sessionId: string } } } }
      ).__vm
        .get(1)
        .snapshot().sessionId,
  );
  const returned = () =>
    win.evaluate(
      () =>
        (
          (
            window as unknown as {
              __vm: { get(n: number): { snapshot(): { rawEnvelopes: { kind: string }[] } } };
            }
          ).__vm
            .get(1)
            .snapshot().rawEnvelopes ?? []
        ).filter((envelope) => envelope.kind === "Returned").length,
    );
  const switched = await daemonOf(win).call("PATCH", `/api/session/${sessionId}`, {
    driver: "deterministic",
    driver_params: {
      script: [
        ["read_file", ["src/other.ts"]],
        ["edit_file", ["src/cart.ts", EDIT_SEARCH, EDIT_REPLACE]],
      ],
    },
  });
  if (!switched.ok) throw new Error(`the scripted driver: HTTP ${switched.status}`);
  const before = await returned();
  const box = win.locator('[data-editor-area="bottom"] textarea[data-input-bar]').first();
  await box.click();
  await box.fill("Edit src/cart.ts.");
  await win.keyboard.press("Enter");
  await untilSettled(
    win,
    "the scripted turn's Returned",
    returned,
    (count) => count > before,
    60_000,
  );
  await untilSettled(
    win,
    "the edit on screen",
    () => codeLines(win),
    (lines) => lines.includes(EDIT_REPLACE),
  );
  await settled(win);
}

export async function captureEditorScreens(
  win: Page,
  shoot: (screen: EditorScreen) => Promise<void>,
): Promise<void> {
  await win.keyboard.press("Meta+Shift+E");
  await win.locator("[data-editor-area=left]").first().waitFor({ timeout: 10_000 });
  await win.locator('[data-tree-row="src"]').first().click();
  await showFile(win, "src/cart.ts", "export const taxRate = 0.2;");
  await win.locator('[data-outline-row="Cart"]').first().waitFor({ timeout: 15_000 });
  await settled(win);
  await baseRead(win);
  await shoot("editor-tree");

  const query = win.locator('[data-find-input="query"]').first();
  await query.fill("price");
  await untilSettled(
    win,
    "find count",
    () => win.locator("[data-find-count]").first().textContent(),
    (text) => /\d/.test(text ?? ""),
  );
  await baseRead(win);
  await shoot("editor-inspector");
  await query.fill("");
  await settled(win);

  await leftTab(win, "search");
  await win.locator('[data-search-input="query"]').first().fill("price");
  await untilSettled(
    win,
    "search results",
    () => win.locator("[data-search-summary]").first().textContent(),
    (text) => /\d/.test(text ?? ""),
  );
  await baseRead(win);
  await shoot("editor-search");
  await win.locator('[data-search-input="query"]').first().fill("");
  await leftTab(win, "files");

  await win.locator('[data-tree-row="docs"]').first().click();
  await showFile(win, "src/other.ts", "export const label = 'other';");
  await leftTab(win, "open");
  await win.locator('[data-left-row="open"]').first().waitFor({ timeout: 10_000 });
  await baseRead(win);
  await shoot("editor-open-tab");

  await leftTab(win, "files");
  await showFile(win, "src/cart.ts", "export const taxRate = 0.2;");
  await runScriptedTurn(win);
  await leftTab(win, "activity");
  await win.locator('[data-left-row="activity"]').first().waitFor({ timeout: 10_000 });
  await baseRead(win);
  await shoot("editor-activity-tab");

  await leftTab(win, "files");
  await baseRead(win);
  await shoot("editor-followed-edit");

  await win.locator('[data-tree-row="README.md"]').first().click();
  await win.locator('[data-editor-tab="README.md"]').first().click({ button: "right" });
  await win.locator("[data-context-menu]").first().waitFor({ state: "visible", timeout: 5_000 });
  await win.locator('[data-context-item="show rendered"]').first().click();
  await win.locator("[data-md-view]").first().waitFor({ state: "visible", timeout: 10_000 });
  await settled(win);
  await baseRead(win);
  await shoot("editor-markdown");

  await win.locator('[data-editor-tab="src/other.ts"]').first().click();
  await win.keyboard.press("Meta+d");
  await win.locator("[data-editor-group]").nth(1).waitFor({ timeout: 5_000 });
  await win.locator('[data-tree-row="docs/notes.txt"]').first().click();
  await untilSettled(
    win,
    "notes.txt in the second group",
    () =>
      win.evaluate(
        () =>
          document
            .querySelectorAll("[data-editor-group]")[1]
            ?.querySelector("[data-editor-code]")
            ?.shadowRoot?.querySelector(".cm-line")?.textContent ?? "",
      ),
    (text) => text.startsWith("The price"),
  );
  await settled(win);
  await baseRead(win);
  await shoot("editor-two-groups");

  await win.keyboard.press("Meta+Shift+E");
  await settled(win);
}
