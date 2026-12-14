// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Hand saves and the inspector outline caret in the scratch cart workspace.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { settled } from "../library/window_reading";
import { daemonOf } from "../library/daemon_client";

export const FILE = "src/cart.ts";

const HAND = "// cart: the items and their total\n// kept by hand\n";

export async function call(
  win: Page,
  method: string,
  url: string,
  body?: unknown,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each endpoint's body has its own fields; callers coerce the one they read
): Promise<{ status: number; data: any }> {
  const got = await daemonOf(win).call(method, url, body);
  return { status: got.status, data: got.data };
}

export async function checkCaretAfterSaves(win: Page, ws: string, api: string): Promise<void> {
  writeFileSync(
    join(ws, FILE),
    readFileSync(join(ws, FILE), "utf8").replace("TAX_RATE = 0.08;", "TAX_RATE = 0.0825;"),
  );

  const read = await call(win, "GET", `${api}/file?path=${encodeURIComponent(FILE)}`);
  const saved = await call(win, "PUT", `${api}/file?path=${encodeURIComponent(FILE)}`, {
    text: HAND + String(read.data.text),
    base_sha256: read.data.sha256,
    view: "editor",
  });
  if (saved.status !== 200)
    throw new Error(`the save: ${saved.status} ${JSON.stringify(saved.data)}`);

  await win.waitForFunction(
    (seq) =>
      (
        (
          window as unknown as {
            __vm: { get(n: number): { snapshot(): { rawEnvelopes: { seq: number }[] } } };
          }
        ).__vm
          .get(1)
          .snapshot().rawEnvelopes ?? []
      ).some((e) => e.seq === seq),
    saved.data.seq as number,
    { timeout: 15_000 },
  );
  await win.keyboard.press("Meta+Shift+E");
  await win.locator('[data-tree-row="src"]').first().click();
  await win.locator(`[data-tree-row="${FILE}"]`).first().click();

  await win
    .locator("[data-editor-code] .cm-line", { hasText: "this.items.reduce" })
    .first()
    .waitFor({ timeout: 15_000 });
  await win
    .locator("[data-editor-code] .cm-line", { hasText: "this.items.reduce" })
    .first()
    .click();
  const totalLine =
    readFileSync(join(ws, FILE), "utf8")
      .split("\n")
      .findIndex((l) => l.includes("total(): number {")) + 1;
  await win.waitForFunction(
    () =>
      document
        .querySelector('[data-outline-row][data-current="1"]')
        ?.getAttribute("data-outline-row") === "total",
    undefined,
    { timeout: 10_000 },
  );
  const lit = await win.evaluate(
    () =>
      document.querySelector('[data-outline-row][data-current="1"] [data-current-line]')
        ?.textContent,
  );
  if (lit !== String(totalLine))
    throw new Error(`OUTLINE lights total at line ${lit}; the file has it at ${totalLine}`);
  const again = await call(win, "GET", `${api}/file?path=${encodeURIComponent(FILE)}`);
  const resaved = await call(win, "PUT", `${api}/file?path=${encodeURIComponent(FILE)}`, {
    text: String(again.data.text),
    base_sha256: again.data.sha256,
    view: "editor",
  });
  if (resaved.status !== 200) throw new Error(`the second save: ${resaved.status}`);
  await win.waitForFunction(
    () => document.querySelectorAll("[data-history-row]").length === 4,
    undefined,
    { timeout: 15_000 },
  );
  await settled(win);
  const relit = await win.evaluate(
    () =>
      document
        .querySelector('[data-outline-row][data-current="1"]')
        ?.getAttribute("data-outline-row") ?? null,
  );
  if (relit !== "total")
    throw new Error(
      `after a write landed and the file was read again, OUTLINE lights ${relit}; the caret did not keep its line`,
    );
}
