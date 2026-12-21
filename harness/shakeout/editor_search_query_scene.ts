// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Name and content searches, query options and match navigation in the editor.

import { join } from "node:path";
import type { Page } from "playwright";
import { editorSnapshot, untilSettled } from "../library/window_reading";
import { readPixels } from "../pixel/editor_anchor_reading";
import { isSameJson } from "../library/json_text";

export const rows = (win: Page) =>
  win.evaluate(
    `Array.from(document.querySelectorAll("[data-search-line]")).map(function (e) { return e.getAttribute("data-search-line"); })`,
  ) as Promise<string[]>;
const litWords = (win: Page) =>
  win.evaluate(
    `Array.from(document.querySelectorAll("[data-search-line] span[style*='background']")).map(function (e) { return e.textContent; })`,
  ) as Promise<string[]>;
export const summary = (win: Page) => win.locator("[data-search-summary]").first().textContent();
const outside = (win: Page) =>
  win.evaluate(
    `(function () { var col = document.querySelector("[data-editor-area=left]").getBoundingClientRect(); return Array.from(document.querySelectorAll("[data-search-input], [data-search-toggle], [data-search-next], [data-search-replace], [data-search-details], [data-search-count]")).filter(function (e) { var r = e.getBoundingClientRect(); return r.right > col.right + 0.5 || r.left < col.left - 0.5; }).map(function (e) { return e.outerHTML.slice(0, 60); }); })()`,
  ) as Promise<string[]>;

export async function checkQueries(win: Page, shots: string, folded: string[], exact: string[]) {
  await win.keyboard.press("Meta+Shift+E");
  await win.locator("[data-editor-area=left]").first().waitFor({ timeout: 10_000 });
  await win.keyboard.press("Meta+Shift+F");
  await untilSettled(
    win,
    "the search tab",
    () => editorSnapshot(win),
    (s) => s.leftTab === "search",
    10_000,
  );
  await untilSettled(
    win,
    "the query focused",
    () =>
      win.evaluate(
        `document.activeElement && document.activeElement.getAttribute("data-search-input")`,
      ),
    (v) => v === "query",
    10_000,
  );

  const names = () =>
    win.evaluate(
      `Array.from(document.querySelectorAll("[data-search-name]")).map(function (e) { return e.getAttribute("data-kind") + ":" + e.getAttribute("data-search-name"); })`,
    ) as Promise<string[]>;
  await win.keyboard.type("jpeg");
  await untilSettled(
    win,
    "jpeg by its extension",
    () => names(),
    (n) => isSameJson(n, ["file:assets/hero.jpeg"]),
    10_000,
  );
  await untilSettled(
    win,
    "jpeg's count",
    () => summary(win),
    (t) => t === "1 name",
    10_000,
  );
  await win.locator('[data-search-input="query"]').first().fill("lib");
  await untilSettled(
    win,
    "lib, the folder first",
    () => names(),
    (n) => n[0] === "dir:src/lib" && n.includes("file:src/lib/cart.ts"),
    10_000,
  );
  await win.screenshot({ path: join(shots, "names.png") });
  await win.locator('[data-search-name="src/lib"]').first().click();
  await untilSettled(
    win,
    "the folder opened in the tree",
    () =>
      win
        .locator('[data-tree-row="src/lib/cart.ts"]')
        .count()
        .then(async (count) => count > 0 && (await editorSnapshot(win)).leftTab === "files"),
    (v) => v,
    10_000,
  );
  await win.locator('[data-editor-left-tab="search"]').first().click();
  await win.locator('[data-search-input="query"]').first().fill("lib/cart");
  await untilSettled(
    win,
    "a path fragment",
    () => names(),
    (n) => isSameJson(n, ["file:src/lib/cart.ts"]),
    10_000,
  );
  await win.locator('[data-search-input="query"]').first().fill("tax");
  await untilSettled(
    win,
    "tax by name first",
    () => names(),
    (n) => n[0] === "file:src/lib/tax.ts",
    10_000,
  );
  await win.locator('[data-search-input="query"]').first().focus();
  await win.keyboard.press("Enter");
  await untilSettled(
    win,
    "↵ opened tax.ts",
    () => editorSnapshot(win),
    (s) => s.active === "src/lib/tax.ts",
    10_000,
  );
  await untilSettled(
    win,
    "the code focused",
    () =>
      win.evaluate(
        `!!(document.activeElement && document.activeElement.hasAttribute("data-editor-code"))`,
      ) as Promise<boolean>,
    (v) => v,
    10_000,
  );
  await win.keyboard.press("Meta+Shift+F");
  await untilSettled(
    win,
    "the query focused again",
    () =>
      win.evaluate(
        `document.activeElement && document.activeElement.getAttribute("data-search-input")`,
      ),
    (v) => v === "query",
    10_000,
  );
  await win.keyboard.press("Backspace");
  await win.keyboard.type("priceCents");

  await untilSettled(
    win,
    "the folded rows",
    () => rows(win),
    (r) => isSameJson(r, folded),
    10_000,
  );
  await untilSettled(
    win,
    "the folded summary",
    () => summary(win),
    (t) => t === "7 matches in 5 files",
    10_000,
  );
  const lit = await litWords(win);
  if (lit.length !== 7 || lit.some((w) => w.toLowerCase() !== "pricecents"))
    throw new Error(`lit ${JSON.stringify(lit)}`);
  const shot = join(shots, "search.png");
  const px = await readPixels(win, shot, 0);
  if ("error" in px.anchor3 || px.anchor3.left_tab !== "search")
    throw new Error(`the anchor's third row with the search tab: ${JSON.stringify(px.anchor3)}`);
  const row3 = px.anchor3;

  await win.locator('[data-search-toggle="case"]').first().click();
  await untilSettled(
    win,
    "the exact-case rows",
    () => rows(win),
    (r) => isSameJson(r, [...exact, "src/lib/tax.ts:1"]),
    10_000,
  );
  await win.locator('[data-search-toggle="word"]').first().click();
  await untilSettled(
    win,
    "the whole-word rows",
    () => rows(win),
    (r) => isSameJson(r, exact),
    10_000,
  );
  await win.locator('[data-search-toggle="word"]').first().click();
  await win.locator('[data-search-toggle="regexp"]').first().click();
  await win.locator('[data-search-input="query"]').first().fill("priceCents:\\s\\d+");
  await untilSettled(
    win,
    "the pattern's rows",
    () => rows(win),
    (r) => isSameJson(r, ["src/lib/menu.ts:2", "src/lib/menu.ts:3"]),
    10_000,
  );
  await win.locator('[data-search-toggle="regexp"]').first().click();
  await win.locator('[data-search-toggle="case"]').first().click();
  await win.locator('[data-search-input="query"]').first().fill("priceCents");
  await untilSettled(
    win,
    "the folded rows again",
    () => rows(win),
    (r) => isSameJson(r, folded),
    10_000,
  );
  await win.locator("[data-search-details]").first().click();
  await win.locator('[data-search-input="exclude"]').first().fill("tests");
  await untilSettled(
    win,
    "the rows without tests",
    () => rows(win),
    (r) => isSameJson(r, folded.slice(0, 6)),
    10_000,
  );
  const out = await outside(win);
  if (out.length) throw new Error(`outside the left column: ${JSON.stringify(out)}`);
  await win.locator('[data-search-input="exclude"]').first().fill("");
  await win.locator("[data-search-details]").first().click();
  await win.locator('[data-search-toggle="case"]').first().click();
  await win.locator('[data-search-toggle="word"]').first().click();
  await untilSettled(
    win,
    "the whole-word rows again",
    () => rows(win),
    (r) => isSameJson(r, exact),
    10_000,
  );

  await win.locator('[data-search-input="query"]').first().focus();
  await win.keyboard.press("Enter");
  await untilSettled(
    win,
    "the first match opened",
    () => editorSnapshot(win),
    (s) => s.active === "src/lib/cart.ts" && s.caretLine === 2,
    10_000,
  );
  await win.keyboard.press("Enter");
  await untilSettled(
    win,
    "the next match opened",
    () => editorSnapshot(win),
    (s) => s.active === "src/lib/cart.ts" && s.caretLine === 4,
    10_000,
  );
  await win.locator('[data-search-line="src/lib/menu.ts:2"]').first().click();
  await untilSettled(
    win,
    "the clicked match opened",
    () => editorSnapshot(win),
    (s) => s.active === "src/lib/menu.ts" && s.caretLine === 2,
    10_000,
  );
  return { row3, shot };
}
