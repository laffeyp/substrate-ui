// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the boot script hands the window (sprint 211; plan PLAN-2026-11-04-shell-to-react-r5.md,
// A7).
//
// src/renderer/main.tsx writes the menu's keys and commands into the channel here. App subscribes
// to it. (boot.ts used to reach the dc-runtime component through React's private fiber fields
// instead, until sprint 211.)
//
// The channel lives on the window, made by whichever copy of this module loads first. The page
// loaded two copies while dc-runtime ran (sprint 212); Vite now bundles one.

import type { MenuCommand } from "../../shared/menu_commands";

interface Channel {
  listeners: Set<(message: ShellMessage) => void>;
  held: ShellMessage[];
}
const KEY = "__substrateMenuCommands";
const scope = globalThis as unknown as Record<string, Channel | undefined>;
const channel: Channel = scope[KEY] ?? (scope[KEY] = { listeners: new Set(), held: [] });

export type ShellCommand = MenuCommand | "leave-editor";
export type ShellMessage = ShellCommand | { accelerator: string } | { commandId: string };

const { listeners, held } = channel;

export function sendCommand(message: ShellMessage): void {
  if (!listeners.size) {
    held.push(message);
    return;
  }
  for (const fn of [...listeners]) fn(message);
}

export function onCommand(fn: (message: ShellMessage) => void): () => void {
  listeners.add(fn);
  for (const message of held.splice(0)) fn(message);
  return () => {
    listeners.delete(fn);
  };
}
