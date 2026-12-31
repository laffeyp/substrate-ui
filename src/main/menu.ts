// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The macOS menu bar. An item that carries a command takes its title and key from the list of
// commands and sends it to the focused window, whose preload script hands it to the page. The other
// items use Electron's built-in roles. Items are enabled and ticked by that window's state.
//
// VS Code's pattern: a window key that fires its item goes back as `menu:key`; a click runs it. An
// Escape key is not registered with the system: it stays the window's, and the item's label carries
// it in brackets. A command run from the window's palette clicks its item here; one with no item of
// its own, the editor's half of a shared item, is sent as its command.

import {
  app,
  Menu,
  shell,
  type BrowserWindow,
  type MenuItem,
  type MenuItemConstructorOptions,
} from "electron";
import { COMMANDS } from "../shared/commands";
import { isMenuCommand, type MenuCommand } from "../shared/menu_commands";
import { isChecked, isEnabled, NO_MENU_STATE, type MenuState } from "../shared/menu_state";

type Sent = (command: string, win: BrowserWindow) => void;
type Click = NonNullable<MenuItemConstructorOptions["click"]>;

const WEBSITE = "https://substrate-ui.org";
const SEPARATOR: MenuItemConstructorOptions = { type: "separator" };
const KEY_IN_LABEL: Partial<Record<string, string>> = { Escape: "Esc", "Shift+Escape": "⇧Esc" };

const EDITOR_PARTNER: Partial<Record<string, string>> = {
  "toggle-find": "editor-find-query",
  "split-right": "editor-split-right",
  "split-down": "editor-split-down",
};

const commandOf = (id: string) => COMMANDS.find((command) => command.id === id);
const titleOf = (id: string): string | undefined => commandOf(id)?.title;
const keyOf = (id: string): string | undefined => commandOf(id)?.accelerator ?? undefined;

const itemIdOf = (id: string): string => (id === "open" ? "menu-open-record" : `menu-${id}`);

function entriesOf(itemId: string) {
  const id = itemId === "menu-open-record" ? "open" : itemId.slice("menu-".length);
  return [id, EDITOR_PARTNER[id] ?? ""].flatMap((each) => commandOf(each) ?? []);
}

let shownWindow: () => BrowserWindow | null = () => null;
let runMenuItem: (id: string) => void = () => undefined;
const states = new Map<number, MenuState>();

function applyTo(items: MenuItem[], state: MenuState): void {
  for (const item of items) {
    const entries = item.id?.startsWith("menu-") ? entriesOf(item.id) : [];
    if (entries.length) {
      item.enabled = entries.some((command) => isEnabled(command, state));
      const checked = isChecked(entries[0].id, state);
      if (checked !== null) item.checked = checked;
    }
    const inner = item.submenu?.items ?? [];
    applyTo(inner, state);
    if (inner.some((child) => child.id?.startsWith("menu-")))
      item.enabled = inner.some((child) => child.type !== "separator" && child.enabled);
  }
}

function applyMenuState(): void {
  const win = shownWindow();
  const state = (win && states.get(win.id)) ?? NO_MENU_STATE;
  for (const top of Menu.getApplicationMenu()?.items ?? [])
    applyTo(top.submenu?.items ?? [], state);
}

function noteMenuState(windowId: number, state: MenuState): void {
  states.set(windowId, state);
  applyMenuState();
}

function forgetMenuState(windowId: number): void {
  states.delete(windowId);
  applyMenuState();
}

function buildTemplate(
  getWin: () => BrowserWindow | null,
  newWindow: () => void,
  sent: Sent,
): { template: MenuItemConstructorOptions[]; send: (command: string) => void } {
  const post = (channel: "menu:key" | "menu:command", word: string, command: string): void => {
    const win = getWin();
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, word);
      sent(command, win);
    }
  };
  const send = (command: string): void => post("menu:command", command, command);
  const keyed =
    (command: string): Click =>
    (_item, _win, event) => {
      const key = keyOf(command);
      if (event?.triggeredByAccelerator && key) post("menu:key", key, command);
      else send(command);
    };
  const byFocus =
    (command: string): Click =>
    () =>
      post("menu:key", keyOf(command) ?? "", command);
  const words: Record<MenuCommand, Click> = {
    open: () => send("open"),
    save: () => send("save"),
    "close-pane": () => send("close-pane"),
    undo: () => send("undo"),
    redo: () => send("redo"),
    "editor-dock": () => send("editor-dock"),
    "editor-swap": () => send("editor-swap"),
    "editor-focus": () => send("editor-focus"),
    "toggle-meta": keyed("toggle-meta"),
    "toggle-assays": keyed("toggle-assays"),
    "toggle-editor": keyed("toggle-editor"),
    "quick-open": keyed("quick-open"),
    settings: keyed("settings"),
    "keyboard-shortcuts": () => send("keyboard-shortcuts"),
  };
  const own: Partial<Record<string, Click>> = {
    "new-window": () => newWindow(),
    "close-window": () => getWin()?.close(),
    website: () => void shell.openExternal(WEBSITE),
  };
  const clickOf = (id: string): Click => {
    if (EDITOR_PARTNER[id]) return byFocus(id);
    return own[id] ?? (isMenuCommand(id) ? words[id] : keyed(id));
  };
  const item = (id: string): MenuItemConstructorOptions => {
    const click = clickOf(id);
    const key = keyOf(id);
    const written = KEY_IN_LABEL[key ?? ""];
    return {
      id: itemIdOf(id),
      label: written ? `${titleOf(id)} [${written}]` : titleOf(id),
      accelerator: written ? undefined : key,
      type: isChecked(id, NO_MENU_STATE) === null ? "normal" : "checkbox",
      click: (clicked, win, event) => {
        click(clicked, win, event);
        applyMenuState();
      },
    };
  };
  const appMenu: MenuItemConstructorOptions = {
    label: "Substrate",
    submenu: [
      { role: "about" },
      SEPARATOR,
      item("settings"),
      SEPARATOR,
      { role: "services" },
      SEPARATOR,
      { role: "hide" },
      { role: "hideOthers" },
      { role: "unhide" },
      SEPARATOR,
      { role: "quit" },
    ],
  };
  const file: MenuItemConstructorOptions = {
    label: "File",
    submenu: [
      item("new-window"),
      item("open"),
      item("save"),
      SEPARATOR,
      item("close-pane"),
      item("close-window"),
    ],
  };
  const edit: MenuItemConstructorOptions = {
    label: "Edit",
    submenu: [
      item("undo"),
      item("redo"),
      SEPARATOR,
      { role: "cut" },
      { role: "copy" },
      { role: "paste" },
      { role: "pasteAndMatchStyle" },
      { role: "delete" },
      { role: "selectAll" },
      SEPARATOR,
      {
        label: "Find",
        submenu: [
          item("toggle-find"),
          item("editor-find-replace"),
          item("editor-search"),
          item("tree-find"),
        ],
      },
      item("add-selection"),
      SEPARATOR,
      {
        label: "Substitutions",
        submenu: [
          { role: "showSubstitutions" },
          SEPARATOR,
          { role: "toggleSmartQuotes" },
          { role: "toggleSmartDashes" },
          { role: "toggleTextReplacement" },
        ],
      },
      { label: "Speech", submenu: [{ role: "startSpeaking" }, { role: "stopSpeaking" }] },
    ],
  };
  const view: MenuItemConstructorOptions = {
    label: "View",
    submenu: [
      item("command-palette"),
      SEPARATOR,
      item("toggle-meta"),
      item("toggle-editor"),
      item("toggle-assays"),
      item("toggle-tools"),
      item("toggle-thinking"),
      SEPARATOR,
      {
        label: "Editor Layout",
        submenu: [
          item("fold-editor-left"),
          item("fold-editor-right"),
          item("fold-editor-bottom"),
          item("editor-dock"),
          item("editor-swap"),
          item("editor-focus"),
        ],
      },
      {
        label: "Reveal",
        submenu: [
          item("reveal-flow-hold"),
          item("reveal-flow-head"),
          item("reveal-rate-up-reply"),
          item("reveal-rate-down-reply"),
          item("reveal-rate-up-thinking"),
          item("reveal-rate-down-thinking"),
        ],
      },
      SEPARATOR,
      { role: "togglefullscreen" },
      { role: "resetZoom" },
      { role: "zoomIn" },
      { role: "zoomOut" },
    ],
  };
  const go: MenuItemConstructorOptions = {
    label: "Go",
    submenu: [
      item("quick-open"),
      SEPARATOR,
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((pane) => item(`pane-${pane}`)),
      SEPARATOR,
      item("split-right"),
      item("split-down"),
    ],
  };
  const session: MenuItemConstructorOptions = {
    label: "Session",
    submenu: [
      item("session-model"),
      item("session-thinking"),
      item("session-rename"),
      SEPARATOR,
      item("interrupt-hard"),
      item("interrupt-soft"),
      SEPARATOR,
      item("session-end"),
    ],
  };
  const windowMenu: MenuItemConstructorOptions = {
    label: "Window",
    role: "window",
    submenu: [
      {
        label: "Minimize",
        click: () => {
          const win = getWin();
          if (win && !win.isDestroyed()) win.minimize();
        },
      },
      { role: "zoom" },
      SEPARATOR,
      { role: "front" },
    ],
  };
  const help: MenuItemConstructorOptions = {
    label: "Help",
    role: "help",
    submenu: [
      item("keyboard-shortcuts"),
      item("website"),
      SEPARATOR,
      { label: "Developer", submenu: [{ role: "reload" }, { role: "toggleDevTools" }] },
    ],
  };
  const isMac = process.platform === "darwin";
  return {
    template: [...(isMac ? [appMenu] : []), file, edit, view, go, session, windowMenu, help],
    send,
  };
}

function installMenu(getWin: () => BrowserWindow | null, newWindow: () => void, sent: Sent) {
  const { template, send } = buildTemplate(getWin, newWindow, sent);
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
  runMenuItem = (id) => {
    if (!commandOf(id)) return;
    const item = menu.getMenuItemById(itemIdOf(id));
    if (item) (item as unknown as { click(): void }).click();
    else send(id);
  };
  shownWindow = getWin;
  app.on("browser-window-focus", () => applyMenuState());
  applyMenuState();
  return menu;
}

export { installMenu, noteMenuState, forgetMenuState, runMenuItem };
