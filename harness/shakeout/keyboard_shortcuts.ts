// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The Keyboard Shortcuts page.
//
// Help ▸ Keyboard Shortcuts is enabled, and a click opens a dialog headed KEYBOARD SHORTCUTS with
// "Meta" at ⌘M, "Pane 1" at ⌘1, the input bar's "send" at ↵, the keys of Electron's role items and
// of the boxes, in two columns, one row for each title and key and each interrupt once. Escape, or
// a click outside, closes it and the input bar has the cursor again. ⇧⌘P, "keyboard" and ↵ open it
// too. Each opening is one KEYBOARD_SHORTCUTS_OPENED.

import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { clickMenuItem, setContentSize } from "../library/main_process_driving";
import { firstTurn } from "../library/pane_driving";
import { settled, waitForApp, windowSignals } from "../library/window_reading";

const DIALOG = "[data-keyboard-shortcuts]";
const BAR = 'textarea[data-input-pane="1"]';
const ITEM = "menu-keyboard-shortcuts";
const OPENINGS = 3;
const WANTED = [
  ["View", "Meta", "⌘M"],
  ["Go", "Pane 1", "⌘1"],
  ["the input bar", "send", "↵"],
  ["Substrate", "Hide Substrate", "⌘H"],
  ["Substrate", "Hide Others", "⌥⌘H"],
  ["Substrate", "Quit Substrate", "⌘Q"],
  ["Edit", "Cut", "⌘X"],
  ["Edit", "Copy", "⌘C"],
  ["Edit", "Paste", "⌘V"],
  ["Edit", "Paste and Match Style", "⌥⇧⌘V"],
  ["Edit", "Select All", "⌘A"],
  ["Edit", "Find", "⌘F"],
  ["View", "Toggle Full Screen", "⌃⌘F"],
  ["View", "Actual Size", "⌘0"],
  ["View", "Zoom In", "⌘+"],
  ["View", "Zoom Out", "⌘-"],
  ["Go", "Split Right", "⌘D"],
  ["Go", "Split Down", "⇧⌘D"],
  ["Help", "Reload", "⌘R"],
  ["Help", "Toggle Developer Tools", "⌥⌘I"],
  ["Quick Open", "open behind", "⌘↵"],
  ["the picker", "move / pick", "↑↓←→ · ↵"],
  ["find in file", "next / previous match", "↵ · ⇧↵"],
  ["the top-bar rename", "save", "↵"],
  ["the bytes view", "start and end of the row", "Home · End"],
];
const ONCE = ["interrupt", "stop after this tool"];

const drawnRows = (win: Page): Promise<string[][]> =>
  win.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-shortcut-row]")).map((row) => [
      row.dataset.shortcutGroup ?? "",
      ...Array.from(row.children).map((cell) => cell.textContent ?? ""),
    ]),
  );

const columns = (win: Page): Promise<number> =>
  win.evaluate(
    () =>
      new Set(
        Array.from(document.querySelectorAll("[data-shortcut-row]")).map((row) =>
          Math.round(row.getBoundingClientRect().left),
        ),
      ).size,
  );

async function opened(win: Page): Promise<void> {
  await win
    .locator(DIALOG)
    .waitFor({ timeout: 10_000 })
    .catch(() => {
      throw new Error("no Keyboard Shortcuts dialog");
    });
}

const gone = (win: Page) => win.locator(DIALOG).waitFor({ state: "detached", timeout: 10_000 });

async function cursorInBar(win: Page): Promise<void> {
  await win
    .waitForFunction((selector) => document.activeElement?.matches(selector) === true, BAR, {
      timeout: 10_000,
    })
    .catch(() => {
      throw new Error("the cursor is not back in the input bar");
    });
}

async function opensFromTheMenu(app: ElectronApplication, win: Page): Promise<void> {
  const enabled = await app.evaluate(
    ({ Menu }, id) => Menu.getApplicationMenu()?.getMenuItemById(id)?.enabled,
    ITEM,
  );
  if (!enabled) throw new Error("Help ▸ Keyboard Shortcuts is disabled");
  await win.locator(BAR).click();
  await clickMenuItem(app, ITEM);
  await opened(win);
  const heading = await win.locator(DIALOG).innerText();
  if (!heading.startsWith("KEYBOARD SHORTCUTS"))
    throw new Error(`the dialog begins ${heading.slice(0, 40)}`);
}

async function listsTheKeys(win: Page): Promise<void> {
  const rows = (await drawnRows(win)).map((row) => String(row));
  const missing = WANTED.filter((row) => !rows.includes(String(row)));
  if (missing.length) throw new Error(`no row ${missing.join("; ")} in ${rows.length} rows`);
  const drawn = await columns(win);
  if (drawn !== 2) throw new Error(`the keys are in ${drawn} columns`);
}

async function listsEachKeyOnce(win: Page): Promise<void> {
  const rows = await drawnRows(win);
  const written = rows.map((row) => String(row));
  const twice = written.filter((row, at) => written.indexOf(row) !== at);
  if (twice.length) throw new Error(`listed twice: ${twice.join("; ")}`);
  for (const wanted of ONCE) {
    const found = rows.filter(([, title]) => title.toLowerCase() === wanted);
    if (found.length !== 1 || found[0][0] !== "Session")
      throw new Error(`${wanted} is listed ${found.length} times`);
  }
}

async function closesAndReturns(win: Page): Promise<void> {
  await win.keyboard.press("Escape");
  await gone(win);
  await cursorInBar(win);
}

async function closesOnAClickOutside(app: ElectronApplication, win: Page): Promise<void> {
  await clickMenuItem(app, ITEM);
  await opened(win);
  await win.mouse.click(5, 5);
  await gone(win);
  await cursorInBar(win);
}

async function opensFromThePalette(win: Page): Promise<void> {
  await win.keyboard.press("Meta+Shift+P");
  await win.waitForFunction(
    () => document.activeElement?.matches("[data-palette-input]") === true,
    undefined,
    { timeout: 10_000 },
  );
  await win.keyboard.type("keyboard");
  await win.keyboard.press("Enter");
  await opened(win);
  await win.keyboard.press("Escape");
  await gone(win);
  await cursorInBar(win);
}

async function isRecorded(win: Page): Promise<void> {
  await settled(win);
  const openings = (await windowSignals(win)).filter(
    (signal) => signal.name === "KEYBOARD_SHORTCUTS_OPENED",
  ).length;
  if (openings !== OPENINGS) throw new Error(`${openings} KEYBOARD_SHORTCUTS_OPENED`);
}

function steps(app: ElectronApplication, win: Page): [string, () => Promise<void>][] {
  return [
    ["Help ▸ Keyboard Shortcuts opens the page", () => opensFromTheMenu(app, win)],
    ["the menus', roles' and boxes' keys are listed in two columns", () => listsTheKeys(win)],
    ["each title and key once, each interrupt once", () => listsEachKeyOnce(win)],
    ["Escape closes it and the input bar has the cursor", () => closesAndReturns(win)],
    ["a click outside closes it the same way", () => closesOnAClickOutside(app, win)],
    ["⇧⌘P, keyboard, ↵ opens it", () => opensFromThePalette(win)],
    ["each opening is recorded", () => isRecorded(win)],
  ];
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
    await settled(win);

    for (const [shown, step] of steps(app, win)) {
      await step();
      seen.push(shown);
    }

    console.log(`keyboard_shortcuts: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (error) {
    console.error(
      `keyboard_shortcuts: FAIL — ${(error as Error).message}; passed: ${seen.join("; ") || "none"}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
