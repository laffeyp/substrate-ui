// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The menu bar's titles and items, and which items are greyed and ticked.
//
// The menus are read from Electron's menu model, since native menus draw outside the page. With no
// session Session ▸ Model… is disabled; after a turn it is enabled and a click leaves `/model ` in
// the input bar; with Assays over the pane it is disabled. Outside the editor Go ▸ Quick Open… is
// disabled. Opening Meta ticks View ▸ Meta.

import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { clickMenuItem } from "../library/main_process_driving";
import { firstVisible, waitForApp } from "../library/window_reading";

type Entry = string | [string, Entry[]];

const LINE = "---";
const OPENED = ["Find", "Editor Layout", "Reveal", "Developer"];

const menus = (name: string): [string, Entry[]][] => [
  [
    "Substrate",
    [
      `About ${name}`,
      LINE,
      "Settings…",
      LINE,
      "Services",
      LINE,
      `Hide ${name}`,
      "Hide Others",
      "Show All",
      LINE,
      `Quit ${name}`,
    ],
  ],
  ["File", ["New Window", "Open Record…", "Save", LINE, "Close Pane", "Close Window"]],
  [
    "Edit",
    [
      "Undo",
      "Redo",
      LINE,
      "Cut",
      "Copy",
      "Paste",
      "Paste and Match Style",
      "Delete",
      "Select All",
      LINE,
      ["Find", ["Find", "Replace", "Search Workspace", "Find in Files Tree"]],
      "Add Selection to Prompt",
      LINE,
      "Substitutions",
      "Speech",
    ],
  ],
  [
    "View",
    [
      "Command Palette…",
      LINE,
      "Meta",
      "Editor",
      "Assays",
      "Tool Output Expanded",
      "Thinking Open",
      LINE,
      [
        "Editor Layout",
        [
          "Left Column",
          "Right Column",
          "Bottom Panel",
          "Dock Terminal Right",
          "Swap Sides",
          "Focus",
        ],
      ],
      [
        "Reveal",
        ["Pause", "Jump to End", "Faster", "Slower", "Thinking Faster", "Thinking Slower"],
      ],
      LINE,
      "Toggle Full Screen",
      "Actual Size",
      "Zoom In",
      "Zoom Out",
    ],
  ],
  [
    "Go",
    [
      "Quick Open…",
      LINE,
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((pane) => `Pane ${pane}`),
      LINE,
      "Split Right",
      "Split Down",
    ],
  ],
  [
    "Session",
    [
      "Model…",
      "Thinking…",
      "Rename…",
      LINE,
      "Interrupt [Esc]",
      "Stop After This Tool [⇧Esc]",
      LINE,
      "End Session",
    ],
  ],
  ["Window", ["Minimize", "Zoom", LINE, "Bring All to Front"]],
  [
    "Help",
    [
      "Keyboard Shortcuts",
      "Substrate Website",
      LINE,
      ["Developer", ["Reload", "Toggle Developer Tools"]],
    ],
  ],
];

const drawnMenus = (app: ElectronApplication): Promise<[string, Entry[]][]> =>
  app.evaluate(
    ({ Menu }, opened) =>
      (Menu.getApplicationMenu()?.items ?? []).map((top): [string, Entry[]] => [
        top.label,
        (top.submenu?.items ?? []).map((item): Entry => {
          if (item.type === "separator") return "---";
          if (!item.submenu || !opened.includes(item.label)) return item.label;
          return [
            item.label,
            item.submenu.items.map((child) => (child.type === "separator" ? "---" : child.label)),
          ];
        }),
      ]),
    OPENED,
  );

async function becomes(
  app: ElectronApplication,
  id: string,
  field: "enabled" | "checked",
  wanted: boolean,
): Promise<void> {
  let got: boolean | null = null;
  for (let tick = 0; tick < 100; tick++) {
    got = await app.evaluate(
      ({ Menu }, [itemId, key]) => {
        const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
        return item ? item[key as "enabled" | "checked"] : null;
      },
      [id, field],
    );
    if (got === wanted) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`${id} has ${field} ${got}, want ${wanted}`);
}

const barHolds = (win: Page, text: string) =>
  win.waitForFunction(
    (wanted) => {
      const focused = document.activeElement;
      return (
        focused instanceof HTMLTextAreaElement &&
        focused.hasAttribute("data-input-bar") &&
        focused.value === wanted
      );
    },
    text,
    { timeout: 10_000 },
  );

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const seen: string[] = [];
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);

    const name = await app.evaluate(({ app: electronApp }) => electronApp.name);
    const wanted = menus(name);
    const drawn = await drawnMenus(app);
    const titles = drawn.map(([title]) => title);
    if (String(titles) !== String(wanted.map(([title]) => title)))
      throw new Error(`the menu bar is ${titles.join(", ")}`);
    for (const [at, [title, items]] of wanted.entries())
      if (JSON.stringify(drawn[at][1]) !== JSON.stringify(items))
        throw new Error(`${title} holds ${JSON.stringify(drawn[at][1])}`);
    seen.push("the menus hold their items in order");

    await becomes(app, "menu-session-model", "enabled", false);
    await becomes(app, "menu-quick-open", "enabled", false);
    seen.push("with no session Model… is greyed; outside the editor Quick Open… is greyed");

    await bindPaneAsUser(win, "deterministic");
    await firstVisible(win, "textarea[data-input-bar]").fill("hello");
    await win.keyboard.press("Enter");
    await becomes(app, "menu-session-model", "enabled", true);
    await win.waitForFunction(
      () =>
        !!(
          window as unknown as {
            __vm?: { get(n: number): { snapshot(): { parkReason: unknown } } };
          }
        ).__vm
          ?.get(1)
          ?.snapshot().parkReason,
      undefined,
      { timeout: 30_000 },
    );
    await clickMenuItem(app, "menu-session-model");
    await barHolds(win, "/model ");
    seen.push("after a turn Model… is enabled and leaves /model in the input bar");

    await clickMenuItem(app, "menu-toggle-assays");
    await becomes(app, "menu-session-model", "enabled", false);
    await becomes(app, "menu-session-end", "enabled", false);
    await clickMenuItem(app, "menu-toggle-assays");
    await becomes(app, "menu-session-model", "enabled", true);
    seen.push("Assays over the pane greys the Session items");

    await becomes(app, "menu-toggle-meta", "checked", false);
    await clickMenuItem(app, "menu-toggle-meta");
    await becomes(app, "menu-toggle-meta", "checked", true);
    seen.push("opening Meta ticks View ▸ Meta");

    console.log(`menu_layout: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (error) {
    console.error(
      `menu_layout: FAIL — ${(error as Error).message}; passed: ${seen.join("; ") || "none"}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
