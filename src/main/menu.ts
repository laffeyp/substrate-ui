// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The macOS menu bar. An item that carries a command sends it to the focused window, whose preload
// script hands it to the page. The other items use Electron's built-in roles.
//
// VS Code's pattern: a window key that fires its item goes back as `menu:key`; a click runs it.

import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import { COMMANDS } from "../shared/commands";
import type { MenuCommand } from "../shared/menu_commands";

type Sent = (command: MenuCommand, win: BrowserWindow) => void;
type Click = NonNullable<MenuItemConstructorOptions["click"]>;

const commandOf = (id: string) => COMMANDS.find((command) => command.id === id);
const titleOf = (id: string): string | undefined => commandOf(id)?.title;
const keyOf = (id: string): string | undefined => commandOf(id)?.accelerator ?? undefined;

function buildTemplate(
  getWin: () => BrowserWindow | null,
  newWindow: () => void,
  sent: Sent,
): MenuItemConstructorOptions[] {
  const post = (channel: "menu:key" | "menu:command", word: string, command: MenuCommand): void => {
    const win = getWin();
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, word);
      sent(command, win);
    }
  };
  const send = (command: MenuCommand): void => post("menu:command", command, command);
  const keyed =
    (command: MenuCommand): Click =>
    (_item, _win, event) => {
      const key = keyOf(command);
      if (event?.triggeredByAccelerator && key) post("menu:key", key, command);
      else send(command);
    };
  const isMac = process.platform === "darwin";
  const appName = "substrate";
  const appMenu: MenuItemConstructorOptions = {
    label: appName,
    submenu: [
      { role: "about" },
      { type: "separator" },
      {
        id: "menu-settings",
        label: titleOf("settings"),
        accelerator: keyOf("settings"),
        click: keyed("settings"),
      },
      { type: "separator" },
      { role: "services" },
      { type: "separator" },
      { role: "hide" },
      { role: "hideOthers" },
      { role: "unhide" },
      { type: "separator" },
      { role: "quit" },
    ],
  };
  return [
    ...(isMac ? [appMenu] : []),
    {
      label: "File",
      submenu: [
        {
          id: "menu-new-window",
          label: titleOf("new-window"),
          accelerator: keyOf("new-window"),
          click: () => newWindow(),
        },
        {
          id: "menu-open-record",
          label: titleOf("open"),
          accelerator: keyOf("open"),
          click: () => send("open"),
        },
        {
          id: "menu-save",
          label: titleOf("save"),
          accelerator: keyOf("save"),
          click: () => send("save"),
        },
        { type: "separator" },
        {
          id: "menu-close-pane",
          label: titleOf("close-pane"),
          accelerator: keyOf("close-pane"),
          click: () => send("close-pane"),
        },
        {
          id: "menu-close-window",
          label: titleOf("close-window"),
          accelerator: keyOf("close-window"),
          click: () => {
            const win = getWin();
            if (win) win.close();
          },
        },
      ],
    },
    {
      label: "Edit",
      submenu: [
        {
          id: "menu-undo",
          label: titleOf("undo"),
          accelerator: keyOf("undo"),
          click: () => send("undo"),
        },
        {
          id: "menu-redo",
          label: titleOf("redo"),
          accelerator: keyOf("redo"),
          click: () => send("redo"),
        },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "delete" },
        { role: "selectAll" },
        { type: "separator" },
        {
          label: "Substitutions",
          submenu: [
            { role: "showSubstitutions" },
            { type: "separator" },
            { role: "toggleSmartQuotes" },
            { role: "toggleSmartDashes" },
            { role: "toggleTextReplacement" },
          ],
        },
        { label: "Speech", submenu: [{ role: "startSpeaking" }, { role: "stopSpeaking" }] },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          id: "menu-toggle-meta",
          label: titleOf("toggle-meta"),
          accelerator: keyOf("toggle-meta"),
          click: keyed("toggle-meta"),
        },
        {
          id: "menu-toggle-assays",
          label: titleOf("toggle-assays"),
          accelerator: keyOf("toggle-assays"),
          click: keyed("toggle-assays"),
        },
        {
          id: "menu-toggle-editor",
          label: titleOf("toggle-editor"),
          accelerator: keyOf("toggle-editor"),
          click: keyed("toggle-editor"),
        },
        {
          id: "menu-editor-dock",
          label: titleOf("editor-dock"),
          accelerator: keyOf("editor-dock"),
          click: () => send("editor-dock"),
        },
        {
          id: "menu-editor-swap",
          label: titleOf("editor-swap"),
          accelerator: keyOf("editor-swap"),
          click: () => send("editor-swap"),
        },
        {
          id: "menu-editor-focus",
          label: titleOf("editor-focus"),
          accelerator: keyOf("editor-focus"),
          click: () => send("editor-focus"),
        },
        { type: "separator" },
        { role: "togglefullscreen" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "reload" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Go",
      submenu: [
        {
          id: "menu-quick-open",
          label: titleOf("quick-open"),
          accelerator: keyOf("quick-open"),
          click: keyed("quick-open"),
        },
      ],
    },
    {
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
        { type: "separator" },
        { role: "front" },
      ],
    },
    { role: "help", submenu: [] },
  ];
}

function installMenu(getWin: () => BrowserWindow | null, newWindow: () => void, sent: Sent) {
  const template = buildTemplate(getWin, newWindow, sent);
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
  return menu;
}

export { installMenu };
