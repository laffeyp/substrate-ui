// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The command palette.
//
// ⇧⌘P opens a box 520 wide, 28 below the top of the focused pane, listing the commands whose menu
// items are enabled, twelve rows in view; ↑ and ↓ move the lit row and keep it in view. Typing
// "meta" leaves View ▸ Meta lit, and ↵ opens Meta and closes the box. "split right" and ↵ splits
// the pane. Escape, or a click outside, closes it with nothing run. View ▸ Command Palette… opens
// it. A click on a row runs it.
// In the editor, with a file open, ⇧⌘P opens it too, Escape and a click outside give the code the
// cursor back, and the one Edit ▸ Find row puts the cursor in the file's find box. "new window"
// and ↵ opens a second window. Each opening is one COMMAND_PALETTE_OPENED and each run one
// COMMAND_PALETTE_RAN.

import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { COMMANDS } from "../../src/shared/commands";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { clickMenuItem, setContentSize } from "../library/main_process_driving";
import { firstTurn, openEditor, openFile } from "../library/pane_driving";
import { scratchRepository } from "../library/scratch_repository";
import { settled, untilSettled, waitForApp, windowSignals } from "../library/window_reading";

const BOX = "[data-command-palette]";
const INPUT = "[data-palette-input]";
const META = '[data-vm-transcript-mount="reveal"]';
const FILE = "src/cart.ts";
const CART = "export const price = 1;\nexport const total = price + price;\n";
const RAN = [
  "toggle-meta",
  "split-right",
  "pane-1",
  "toggle-assays",
  "editor-find-query",
  "new-window",
];
const OPENINGS = 10;

const rowIds = (win: Page): Promise<string[]> =>
  win.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-palette-row]")).map(
      (row) => row.dataset.paletteRow ?? "",
    ),
  );

const litRow = (win: Page) =>
  win.evaluate(() => {
    const row = document.querySelector<HTMLElement>('[data-palette-row][data-lit="1"]');
    const list = document.querySelector("[data-palette-list]")?.getBoundingClientRect();
    if (!row || !list) return null;
    const drawn = row.getBoundingClientRect();
    return {
      id: row.dataset.paletteRow ?? "",
      cells: Array.from(row.children).map((cell) => cell.textContent),
      inView: drawn.top >= list.top - 1 && drawn.bottom <= list.bottom + 1,
    };
  });

const rowsInView = (win: Page): Promise<number> =>
  win.evaluate(() => {
    const list = document.querySelector("[data-palette-list]")!.getBoundingClientRect();
    return Array.from(document.querySelectorAll("[data-palette-row]")).filter((row) => {
      const drawn = row.getBoundingClientRect();
      return drawn.top < list.bottom - 1 && drawn.bottom > list.top + 1;
    }).length;
  });

async function enabledCommands(app: ElectronApplication): Promise<string[]> {
  const enabled = await app.evaluate(({ Menu }) => {
    const found: string[] = [];
    const waiting = [...(Menu.getApplicationMenu()?.items ?? [])];
    for (let item = waiting.shift(); item; item = waiting.shift()) {
      if (item.id?.startsWith("menu-") && item.enabled) found.push(item.id);
      waiting.push(...(item.submenu?.items ?? []));
    }
    return found;
  });
  return COMMANDS.map((command) => command.id).filter((id) =>
    enabled.includes(id === "open" ? "menu-open-record" : `menu-${id}`),
  );
}

async function opened(win: Page): Promise<void> {
  await win
    .waitForFunction((selector) => document.activeElement?.matches(selector) === true, INPUT, {
      timeout: 10_000,
    })
    .catch(() => {
      throw new Error("no palette with the cursor in its typed line");
    });
}

const clickCode = (win: Page) => win.locator("[data-editor-code] .cm-line").first().click();

async function cursorIn(win: Page, attribute: string): Promise<void> {
  await win
    .waitForFunction(
      (name) => {
        let focused = document.activeElement;
        while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
        for (let at: Node | null = focused; at; at = at.parentNode ?? (at as ShadowRoot).host)
          if (at instanceof Element && at.hasAttribute(name)) return true;
        return false;
      },
      attribute,
      { timeout: 10_000 },
    )
    .catch(() => {
      throw new Error(`the cursor is not in ${attribute}`);
    });
}

async function open(win: Page): Promise<void> {
  await win.keyboard.press("Meta+Shift+P");
  await opened(win);
}

const gone = (win: Page) => win.locator(BOX).waitFor({ state: "detached", timeout: 10_000 });

async function run(win: Page, typed: string): Promise<void> {
  await open(win);
  await win.keyboard.type(typed);
  await win.keyboard.press("Enter");
  await gone(win);
}

const named = async (win: Page, tag: string) =>
  (await windowSignals(win))
    .filter((signal) => signal.name === tag)
    .map((signal) => signal.payload ?? {});

async function listsTheCommands(app: ElectronApplication, win: Page): Promise<void> {
  await open(win);
  const wanted = await enabledCommands(app);
  const got = await rowIds(win);
  if (String(got) !== String(wanted))
    throw new Error(`the palette lists [${String(got)}], the menu enables [${String(wanted)}]`);
  const inView = await rowsInView(win);
  if (inView !== 12) throw new Error(`${inView} rows are in view, want 12`);
  const pane = await win.locator('[data-pane="1"]').boundingBox();
  const box = await win.locator(BOX).boundingBox();
  if (!pane || !box) throw new Error("no pane or no box to measure");
  if (Math.round(box.width) !== 520 || Math.round(box.y - pane.y) !== 28)
    throw new Error(`the box is ${box.width} wide, ${box.y - pane.y} below the pane's top`);
  for (let press = 0; press < 14; press++) await win.keyboard.press("ArrowDown");
  await untilSettled(
    win,
    "after 14 ↓",
    () => litRow(win),
    (row) => row?.id === wanted[14] && row.inView,
  );
  await win.keyboard.press("ArrowUp");
  await untilSettled(
    win,
    "after ↑",
    () => litRow(win),
    (row) => row?.id === wanted[13],
  );
}

async function runsTheLitRow(win: Page): Promise<void> {
  await win.keyboard.type("meta");
  const lit = await untilSettled(
    win,
    "meta typed",
    () => litRow(win),
    (row) => row?.id === "toggle-meta",
  );
  if (String(lit?.cells) !== "View,Meta,⌘M" || String(await rowIds(win)) !== "toggle-meta")
    throw new Error(`meta leaves ${JSON.stringify(lit)} of [${String(await rowIds(win))}]`);
  await win.keyboard.press("Enter");
  await gone(win);
  await win.locator(META).waitFor({ timeout: 10_000 });
}

async function splitsThePane(win: Page): Promise<void> {
  await run(win, "split right");
  await win.locator('[data-pane="2"]').waitFor({ timeout: 10_000 });
}

async function closesWithNothingRun(win: Page): Promise<void> {
  await settled(win);
  const ran = (await named(win, "COMMAND_PALETTE_RAN")).length;
  await open(win);
  await win.keyboard.press("Escape");
  await gone(win);
  await open(win);
  await win.mouse.click(5, 5);
  await gone(win);
  await settled(win);
  const extra = (await named(win, "COMMAND_PALETTE_RAN")).length - ran;
  const panes = await win.locator("[data-pane]").count();
  const closes = (await named(win, "DIALOG_CLOSED")).slice(-2).map((payload) => payload.outcome);
  if (extra !== 0 || panes !== 2 || String(closes) !== "escape,cancelled")
    throw new Error(`esc and a click outside: ${extra} run, ${panes} panes, ${String(closes)}`);
}

async function opensFromTheMenu(app: ElectronApplication, win: Page): Promise<void> {
  await clickMenuItem(app, "menu-command-palette");
  await opened(win);
  await win.keyboard.type("pane 1");
  await win.keyboard.press("Enter");
  await gone(win);
  await win.waitForFunction(
    () => (document.activeElement as HTMLElement | null)?.dataset.inputPane === "1",
    undefined,
    { timeout: 10_000 },
  );
}

async function runsAClickedRow(win: Page): Promise<void> {
  await open(win);
  await win.locator('[data-palette-row="toggle-assays"]').click();
  await gone(win);
  const assays = win.locator('[data-app-mount="assays"]');
  await assays.waitFor({ timeout: 10_000 });
  await win.keyboard.press("Escape");
  await assays.waitFor({ state: "detached", timeout: 10_000 });
}

async function findsInTheEditor(win: Page, repo: string): Promise<void> {
  await openEditor(win);
  await openFile(win, repo, FILE);
  await clickCode(win);
  await open(win);
  await win.keyboard.press("Escape");
  await gone(win);
  await cursorIn(win, "data-editor-code");
  await clickCode(win);
  await open(win);
  await win.mouse.click(5, 5);
  await gone(win);
  await cursorIn(win, "data-editor-code");
  await open(win);
  await win.keyboard.type("find");
  await untilSettled(
    win,
    "find typed",
    () => rowIds(win),
    (ids) => String(ids) === "editor-find-query",
  );
  await win.keyboard.press("Enter");
  await gone(win);
  await cursorIn(win, "data-find-input");
}

async function opensAWindow(app: ElectronApplication, win: Page): Promise<void> {
  const [second] = await Promise.all([
    app.waitForEvent("window", { timeout: 20_000 }),
    run(win, "new window"),
  ]);
  await waitForApp(second);
}

async function isRecorded(win: Page): Promise<void> {
  const ids = (await named(win, "COMMAND_PALETTE_RAN")).map((payload) => payload.id);
  const openings = (await named(win, "COMMAND_PALETTE_OPENED")).length;
  if (String(ids) !== String(RAN) || openings !== OPENINGS)
    throw new Error(`COMMAND_PALETTE_RAN names [${String(ids)}], ${openings} openings`);
}

function steps(app: ElectronApplication, win: Page, repo: string): [string, () => Promise<void>][] {
  return [
    [
      "⇧⌘P lists the enabled commands, 12 in view, and ↑ ↓ move the lit row",
      () => listsTheCommands(app, win),
    ],
    ["meta leaves View ▸ Meta lit and ↵ opens Meta", () => runsTheLitRow(win)],
    ["split right and ↵ splits the pane", () => splitsThePane(win)],
    ["Escape and a click outside close it with nothing run", () => closesWithNothingRun(win)],
    [
      "View ▸ Command Palette… opens it, and Go ▸ Pane 1 run from it focuses the pane",
      () => opensFromTheMenu(app, win),
    ],
    ["a click on a row runs it", () => runsAClickedRow(win)],
    [
      "in the editor Escape and a click outside give the code the cursor back, one Find row",
      () => findsInTheEditor(win, repo),
    ],
    ["new window and ↵ opens a second window", () => opensAWindow(app, win)],
    ["each opening and each run is recorded", () => isRecorded(win)],
  ];
}

async function main(): Promise<void> {
  const repo = scratchRepository("command-palette", { files: { [FILE]: CART } });
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const seen: string[] = [];
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await setContentSize(app);
    await bindPaneAsUser(win, "deterministic", { folder: repo });
    await firstTurn(win, 1);
    await settled(win);

    for (const [shown, step] of steps(app, win, repo)) {
      await step();
      seen.push(shown);
    }

    console.log(`command_palette: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (error) {
    console.error(
      `command_palette: FAIL — ${(error as Error).message}; passed: ${seen.join("; ") || "none"}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
