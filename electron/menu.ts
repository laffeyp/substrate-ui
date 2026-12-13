// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/menu.ts
// Sprint 080 — native macOS menu bar.
//
// Every menu item that carries a command (File · View items with an
// id starting with "menu-") dispatches to the focused window's renderer
// via webContents.send("menu:<command>", payload). The renderer's
// preload exposes window.native.onMenuCommand for the shell to
// subscribe. Standard Edit / Window / Help entries use Electron's
// built-in roles. UI sprint 147 checked the bar against Apple's HIG
// ("The menu bar", "Keyboards"); the card lists each item and the
// deviations kept (⌘M toggles meta, not Minimize).
//
// One owner per key. The renderer's keydown owns ⌘M, ⌘, ⌘D, ⌘E, ⌘F and ⌘3;
// the menu owns ⌘N, ⌘O, ⌘S, ⌘W, ⇧⌘W, ⌘Z, ⇧⌘Z and ⌃⌘F. Meta, Assays and Settings… carry no
// accelerator: on macOS Electron cannot show a key without registering
// it (registerAccelerator is Linux/Windows only), and a registered one
// would compete with the renderer's handler for the same press.

import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from "electron";

let onSent: (command: string, win: BrowserWindow) => void = () => {};

function send(win: BrowserWindow | null, command: string, payload?: unknown) {
  if (win && !win.isDestroyed()) {
    win.webContents.send("menu:" + command, payload ?? null);
    onSent(command, win);
  }
}

function buildTemplate(
  getWin: () => BrowserWindow | null,
  newWindow: () => void,
): MenuItemConstructorOptions[] {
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

function installMenu(
  getWin: () => BrowserWindow | null,
  newWindow: () => void,
  sent?: (command: string, win: BrowserWindow) => void,
) {
  if (sent) onSent = sent;
  const template = buildTemplate(getWin, newWindow);
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
  return menu;
}

export { installMenu };
