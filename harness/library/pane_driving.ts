// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { settled, waitForExpression } from "./window_reading";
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

/** Starts the attach and returns: the controller's own requests may queue, so the page's promise is
 * not awaited. */
export async function startAttach(win: Page, pane: number, sessionId: string): Promise<void> {
  await win.evaluate(`(function () {
    var vm = window.__vm;
    var c = vm.get(${pane}) || vm.spawn(${pane});
    c.attachExisting(${JSON.stringify(sessionId)});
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

/** Splits the largest pane (the newest of equal ones) along its longer side, so `count` panes share
 *  the window evenly. `splitPane` halves whichever pane has the focus, which in a gate is the pane
 *  it made last: the eighth pane of a 1512 x 945 window is then 94 x 109 px, narrower than the
 *  pane's own 22 px side padding and the bar's 16 px, so its input bar is 0 px wide and a person
 *  could not type in it either (sprint 700). A gate that sends a message from each of eight panes
 *  splits this way. The pane is focused by the click event its own handler takes, so no point is
 *  hit-tested over a picker. */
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

const editorShown = (win: Page) =>
  win.evaluate<boolean>(
    "Array.from(document.querySelectorAll('[data-editor-view]')).some(function (e) { return e.offsetParent !== null; })",
  );

export async function setEditor(win: Page, on: boolean, bound: number): Promise<void> {
  if ((await editorShown(win)) === on) return;
  await win.keyboard.press("Meta+Shift+E");
  await pollUntil(
    `the editor ${on ? "shown" : "hidden"}`,
    bound,
    () => editorShown(win),
    (shown) => shown === on,
  );
}

/** Types `text` in pane `pane`'s input bar and sends it. */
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

/** Where pane `pane` and its input bar are, as the page measures them: what a missed `sendFromPane`
 * names. */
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
