// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The command palette's rows as text: the menu each command reads under, its key as macOS symbols,
// and the rows the typed words leave. Two commands with one menu, title and key are one row, the
// one that applies in fewer places.

import type { Command } from "../../shared/commands";

export const MENU_NAMES: Record<Command["menu"], string> = {
  app: "Substrate",
  file: "File",
  edit: "Edit",
  view: "View",
  go: "Go",
  session: "Session",
  window: "Window",
  help: "Help",
};

const KEY_NAMES: Partial<Record<string, string>> = { Escape: "esc", Plus: "+" };

const MODIFIERS: readonly (readonly [string, string])[] = [
  ["Ctrl", "⌃"],
  ["Alt", "⌥"],
  ["Shift", "⇧"],
  ["CmdOrCtrl", "⌘"],
];

export function keySymbols(accelerator: string): string {
  const held = accelerator.split("+");
  const last = held.pop() ?? "";
  const symbols = MODIFIERS.filter(([name]) => held.includes(name)).map(([, symbol]) => symbol);
  return symbols.join("") + (KEY_NAMES[last] ?? last);
}

function hasNarrower(command: Command, commands: readonly Command[]): boolean {
  return (
    command.when === "always" &&
    commands.some(
      (other) =>
        other.when !== "always" &&
        other.menu === command.menu &&
        other.title === command.title &&
        other.accelerator === command.accelerator,
    )
  );
}

export function paletteRows(commands: readonly Command[], typed: string): Command[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter((command) => {
    if (hasNarrower(command, commands)) return false;
    const row = `${MENU_NAMES[command.menu]} ${command.title}`.toLowerCase();
    return words.every((word) => row.includes(word));
  });
}
