// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

export const MENU_COMMANDS = [
  "open",
  "save",
  "close-pane",
  "undo",
  "redo",
  "toggle-meta",
  "toggle-assays",
  "toggle-editor",
  "editor-dock",
  "editor-swap",
  "editor-focus",
  "quick-open",
  "settings",
  "keyboard-shortcuts",
] as const;

export type MenuCommand = (typeof MENU_COMMANDS)[number];

export function isMenuCommand(word: string): word is MenuCommand {
  return (MENU_COMMANDS as readonly string[]).includes(word);
}
