// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The input bar's slash menu, its hint and Tab completion (sprint 258; plan
// PLAN-2026-11-04-shell-to-react-r5.md, C1). Moved from reveal_component.ts (UI sprints 162–166) as
// functions of the bar's text and the pane controller's `slashCatalog()`, the table `submitLine`
// runs and `/help` prints.

import type { SlashCatalogEntry } from "../../controller";

export const MENU_ROWS = 12;

export type SlashAction = { send: string } | { fill: string };

export interface SlashRow {
  cmd: string;
  desc: string;
  current: boolean;
  choice: boolean;
  action: SlashAction;
}

export function slashRows(
  raw: string,
  catalog: readonly SlashCatalogEntry[],
  notes: Readonly<Record<string, Readonly<Record<string, string>>>>,
): SlashRow[] {
  if (!raw.startsWith("/") || raw.includes("\n")) return [];
  const named = raw.match(/^\/(\S+)\s+(.*)$/);
  if (named) {
    const word = named[1].toLowerCase();
    const cmd = catalog.find((e) => e.name === word || e.aliases.includes(word));
    if (!cmd || !cmd.choices) return [];
    const mine = notes[cmd.name] ?? {};
    return cmd.choices
      .filter((ch) => ch.toLowerCase().startsWith(named[2].toLowerCase()))
      .map((ch) => ({
        cmd: "/" + cmd.name + " " + ch,
        desc: [mine[ch], ch === cmd.current ? "current" : ""].filter(Boolean).join(" · "),
        current: ch === cmd.current,
        choice: true,
        action: { send: "/" + cmd.name + " " + ch },
      }));
  }
  const q = raw.trim().toLowerCase();
  const matches = catalog.filter((c) => ("/" + c.name).startsWith(q));
  if (matches.length === 1 && q.length > 1) return [];
  return matches.map((c) => ({
    cmd: "/" + c.name,
    desc: c.usage === "/" + c.name ? c.about : c.usage.slice(c.name.length + 2) + " · " + c.about,
    current: false,
    choice: false,
    action: c.usage === "/" + c.name ? { send: "/" + c.name } : { fill: "/" + c.name + " " },
  }));
}

export function slashHint(
  raw: string,
  catalog: readonly SlashCatalogEntry[],
): { text: string; left: string } | null {
  if (!raw.startsWith("/") || raw.includes("\n")) return null;
  const named = raw.match(/^\/(\S+)\s/);
  const word = named ? named[1].toLowerCase() : raw.slice(1).toLowerCase();
  const matches = named
    ? catalog.filter((c) => c.name === word || c.aliases.includes(word))
    : catalog.filter((c) => c.name.startsWith(word));
  if (matches.length !== 1) return null;
  const c = matches[0];
  const spelled = Math.max(c.name.length, named ? word.length : 0);
  const longest = c.choices ? 1 + Math.max(0, ...c.choices.map((ch) => ch.length)) : 0;
  const col = spelled + 1 + longest + 3;
  if (raw.length >= col) return null;
  const args = c.usage.slice(c.name.length + 2);
  return { text: args ? args + " · " + c.about : c.about, left: col + "ch" };
}

export function tabComplete(raw: string, catalog: readonly SlashCatalogEntry[]): string | null {
  if (!/^\/\S*$/.test(raw)) return null;
  const typed = raw.slice(1).toLowerCase();
  const names = catalog.map((c) => c.name).filter((n) => n.startsWith(typed));
  if (names.length === 1) return "/" + names[0] + " ";
  if (names.length > 1) {
    let common = names[0];
    for (const n of names) while (!n.startsWith(common)) common = common.slice(0, -1);
    if (common.length > typed.length) return "/" + common;
  }
  return null;
}
