// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The macOS menu bar. An item that carries a command sends `menu:<command>` to the focused window,
// whose preload script hands it to the page; the other items use Electron's built-in roles.
//
// One owner per key. The renderer's keydown owns ⌘M, ⌘, ⌘D, ⌘E, ⌘F and ⌘3; the menu owns ⌘N, ⌘O,
// ⌘S, ⌘W, ⇧⌘W, ⌘Z, ⇧⌘Z and ⌃⌘F. ⌘M toggles Meta, so Minimize carries no key. Meta, Assays and
// Settings… carry no accelerator: on macOS Electron cannot show a key without registering it
// (registerAccelerator is Linux/Windows only), and a registered one would compete with the
// renderer's handler for the same press.

import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import type { MenuCommand } from "../shared/menu_commands";

type Sent = (command: MenuCommand, win: BrowserWindow) => void;

function buildTemplate(
  getWin: () => BrowserWindow | null,
  newWindow: () => void,
  sent: Sent,
): MenuItemConstructorOptions[] {
  const send = (win: BrowserWindow | null, command: MenuCommand): void => {
    if (win && !win.isDestroyed()) {
      win.webContents.send("menu:" + command, null);
      sent(command, win);
    }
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
        label: "Settings…",
        click: () => send(getWin(), "settings"),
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
          label: "New Window",
          accelerator: "CmdOrCtrl+N",
          click: () => newWindow(),
        },
        {
          id: "menu-open-record",
          label: "Open Record…",
          accelerator: "CmdOrCtrl+O",
          click: () => send(getWin(), "open"),
        },
        {
          id: "menu-save",
          label: "Save",
          accelerator: "CmdOrCtrl+S",
          click: () => send(getWin(), "save"),
        },
        { type: "separator" },
        {
          id: "menu-close-pane",
          label: "Close Pane",
          accelerator: "CmdOrCtrl+W",
          click: () => send(getWin(), "close-pane"),
        },
        {
          id: "menu-close-window",
          label: "Close Window",
          accelerator: "CmdOrCtrl+Shift+W",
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
          label: "Undo",
          accelerator: "CmdOrCtrl+Z",
          click: () => send(getWin(), "undo"),
        },
        {
          id: "menu-redo",
          label: "Redo",
          accelerator: "Shift+CmdOrCtrl+Z",
          click: () => send(getWin(), "redo"),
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
          label: "Meta",
          click: () => send(getWin(), "toggle-meta"),
        },
        {
          id: "menu-toggle-assays",
          label: "Assays",
          click: () => send(getWin(), "toggle-assays"),
        },
        {
          id: "menu-toggle-editor",
          label: "Editor",
          click: () => send(getWin(), "toggle-editor"),
        },
        {
          id: "menu-editor-dock",
          label: "Dock Terminal Right",
          click: () => send(getWin(), "editor-dock"),
        },
        { id: "menu-editor-swap", label: "Swap Sides", click: () => send(getWin(), "editor-swap") },
        { id: "menu-editor-focus", label: "Focus", click: () => send(getWin(), "editor-focus") },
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
        { id: "menu-quick-open", label: "Quick Open", click: () => send(getWin(), "quick-open") },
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
