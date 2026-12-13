// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the boot script hands the window (sprint 211; plan PLAN-2026-11-04-shell-to-react-r5.md,
// A7).
//
// web/reveal.ts writes the menu's commands into the channel here. App subscribes to it. (reveal.ts
// used to reach the dc-runtime component through React's private fiber fields instead, until sprint
// 211.)
//
// The channel lives on the window, made by whichever copy of this module loads first. The page
// loaded two copies while dc-runtime ran (sprint 212); Vite now bundles one.

/** The command channel's parts, shared like the store. */
interface Channel {
  listeners: Set<(command: ShellCommand) => void>;
  held: ShellCommand[];
}
const KEY = "__substrateMenuCommands";
const scope = globalThis as unknown as Record<string, Channel | undefined>;
const channel: Channel = scope[KEY] ?? (scope[KEY] = { listeners: new Set(), held: [] });

/** The menu commands the window handles itself. */
export type ShellCommand =
  | "toggle-meta"
  | "toggle-assays"
  | "toggle-editor"
  | "editor-dock"
  | "editor-swap"
  | "editor-focus"
  | "quick-open"
  | "settings"
  | "close-pane"
  | "open"
  | "leave-editor"
  | "save"
  | "undo"
  | "redo";

const { listeners, held } = channel;

/** Delivers the command to every listener, in order; with none yet, holds it for the first. */
export function sendCommand(command: ShellCommand): void {
  if (!listeners.size) {
    held.push(command);
    return;
  }
  for (const fn of [...listeners]) fn(command);
}

export function onCommand(fn: (command: ShellCommand) => void): () => void {
  listeners.add(fn);
  for (const command of held.splice(0)) fn(command);
  return () => {
    listeners.delete(fn);
  };
}
