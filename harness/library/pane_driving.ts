// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
import {
  countModelRows,
  countReturned,
  isAnyDrawn,
  settled,
  untilSettled,
  waitForExpression,
} from "./window_reading";
import { pollUntil, READ_BOUND } from "./step_verdicts";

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

export interface PaneState {
  sessionId: string | null;
  connection: string;
  parkReason: string | null;
  workspacePath: string | null;
  envelopes: number;
}

export const paneState = (win: Page, pane: number) =>
  win.evaluate<PaneState | null>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return null;
  var s = c.snapshot();
  return { sessionId: s.sessionId, connection: s.connection, parkReason: s.parkReason, workspacePath: s.workspacePath, envelopes: s.rawEnvelopes.length };
})()`);

export async function startAttach(win: Page, pane: number, sessionId: string): Promise<void> {
  await win.evaluate(`(function () {
    var vm = window.__vm;
    var c = vm.get(${pane}) || vm.spawn(${pane});
    c.attach.attachExisting(${JSON.stringify(sessionId)});
    return null;
  })()`);
}

export const paneCount = (win: Page) =>
  win.evaluate<number>("document.querySelectorAll('[data-pane]').length");

export async function splitPane(win: Page, count: number): Promise<void> {
  await win.keyboard.press(count % 2 === 0 ? "Meta+d" : "Meta+Shift+d");
  await pollUntil(
    `${count} panes drawn`,
    10_000,
    () => paneCount(win),
    (shown) => shown === count,
  );
}

export async function splitLargest(win: Page, count: number): Promise<void> {
  const wide = await win.evaluate<boolean>(`(function () {
    var best = null;
    Array.prototype.forEach.call(document.querySelectorAll('[data-pane]'), function (e) {
      var r = e.getBoundingClientRect(), area = r.width * r.height, id = Number(e.getAttribute('data-pane'));
      if (!best || area > best.area + 1 || (Math.abs(area - best.area) <= 1 && id > best.id)) best = { e: e, area: area, id: id, wide: r.width >= r.height };
    });
    best.e.click();
    return best.wide;
  })()`);
  await win.keyboard.press(wide ? "Meta+d" : "Meta+Shift+d");
  await pollUntil(
    `${count} panes drawn`,
    10_000,
    () => paneCount(win),
    (shown) => shown === count,
  );
}

export async function setEditor(win: Page, on: boolean, bound: number): Promise<void> {
  if ((await isAnyDrawn(win, "[data-editor-view]")) === on) return;
  await win.keyboard.press("Meta+Shift+E");
  await pollUntil(
    `the editor ${on ? "shown" : "hidden"}`,
    bound,
    () => isAnyDrawn(win, "[data-editor-view]"),
    (shown) => shown === on,
  );
}

export async function clickText(win: Page, text: string): Promise<void> {
  await win
    .locator("span")
    .filter({ hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) })
    .filter({ visible: true })
    .first()
    .click();
  await settled(win);
}

export const clickInPage = (target: Locator): Promise<void> =>
  target.evaluate((element) => {
    (element as HTMLElement).click();
  });

export async function pressTimes(win: Page, key: string, times = 1): Promise<void> {
  for (let press = 0; press < times; press++) await win.keyboard.press(key);
}

export async function pressSettled(win: Page, key: string): Promise<void> {
  await win.keyboard.press(key);
  await settled(win);
}

export async function stateAfterKey<State>(
  win: Page,
  key: string,
  expression: string,
): Promise<State> {
  await pressSettled(win, key);
  return win.evaluate<State>(expression);
}

export async function sendMessage(win: Page, text: string): Promise<void> {
  const bar = win.locator('[data-pane="1"] [data-input-bar]').first();
  await bar.click();
  await bar.fill(text);
  await win.keyboard.press("Enter");
}

export async function sendSettled(win: Page, text: string): Promise<void> {
  await sendMessage(win, text);
  await settled(win);
}

export async function takeTurn(
  win: Page,
  text: string,
  barExpression: string,
  send = sendMessage,
): Promise<void> {
  const before = await countModelRows(win);
  await send(win, text);
  await waitForExpression(
    win,
    `window.__vm.get(1).snapshot().transcript.filter((r) => r.role === "model").length > ${before} && /returned/.test(${barExpression})`,
    { timeout: 20_000 },
  );
}

export async function takeEditorTurn(win: Page, text: string): Promise<void> {
  const before = await countReturned(win);
  const box = win.locator('[data-editor-area="bottom"] textarea[data-input-bar]').first();
  await box.click();
  await box.fill(text);
  await win.keyboard.press("Enter");
  await untilSettled(
    win,
    "the turn's Returned",
    () => countReturned(win),
    (returned) => returned > before,
    300_000,
  );
  await settled(win);
}

export async function sendFromPane(win: Page, pane: number, text: string): Promise<void> {
  const bar = win.locator(`[data-pane="${pane}"] textarea[data-input-bar]`).first();
  try {
    await bar.waitFor({ state: "visible", timeout: READ_BOUND });
  } catch (err) {
    throw new Error(`${(err as Error).message.split("\n")[0]}; ${await barGeometry(win, pane)}`);
  }
  await bar.fill(text);
  await win.keyboard.press("Enter");
}

const barGeometry = (win: Page, pane: number) =>
  win
    .evaluate<string>(
      `(function () {
  var box = function (e) { if (!e) return "absent"; var r = e.getBoundingClientRect(); return Math.round(r.left) + "," + Math.round(r.top) + " " + Math.round(r.width) + "x" + Math.round(r.height); };
  var p = document.querySelector('[data-pane="${pane}"]');
  var t = p && p.querySelector('textarea[data-input-bar]');
  var wrap = t && t.closest('[data-view]');
  return "window " + innerWidth + "x" + innerHeight + "; pane " + box(p) + "; input wrap " + box(wrap) + "; textarea " + box(t) + "; panes drawn " + document.querySelectorAll('[data-pane]').length;
})()`,
    )
    .catch((err: unknown) => `geometry unread: ${(err as Error).message.split("\n")[0]}`);
