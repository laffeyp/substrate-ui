// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The Keyboard Shortcuts dialog, as the canvas's "Help ▸ Keyboard Shortcuts" artboard draws it:
// under each menu the keys of its commands and of Electron's role items, one row for each title and
// key, then the keys that belong to a box, in two columns. It takes the cursor; Escape or a click
// outside closes it.

import * as React from "react";
import { BOX_KEYS, COMMANDS, ROLE_KEYS, type BoxKey, type Command } from "../../shared/commands";
import { keySymbols, MENU_NAMES } from "../surface/command_palette";
import { DialogClosedOutcome } from "../vocabulary/signals.gen";
import { closeDialog } from "./dialog_state";
import { DialogFrame } from "./DialogFrame";
import { keycap } from "./SettingsDialog";

interface ShortcutRow {
  id: string;
  title: string;
  keys: string;
}

interface ShortcutGroup {
  title: string;
  rows: ShortcutRow[];
}

const small: React.CSSProperties = { fontSize: 9.5, letterSpacing: ".14em", color: "#62676f" };
const columns: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: "6px 24px",
  fontSize: 11.5,
};
const groupHead: React.CSSProperties = {
  ...small,
  gridColumn: "1 / -1",
  marginTop: 6,
  textTransform: "uppercase",
};

export function shortcutGroups(
  commands: readonly (Pick<Command, "menu" | "title" | "accelerator"> & { id?: string })[],
  boxKeys: readonly BoxKey[],
): ShortcutGroup[] {
  const groups = new Map<string, ShortcutRow[]>();
  const add = (group: string, row: ShortcutRow) => {
    const rows = groups.get(group) ?? [];
    if (rows.some((other) => other.title === row.title && other.keys === row.keys)) return;
    groups.set(group, [...rows, row]);
  };
  for (const { id = "", menu, title, accelerator } of commands)
    if (accelerator !== null) add(MENU_NAMES[menu], { id, title, keys: keySymbols(accelerator) });
  for (const { group, title, keys } of boxKeys) add(group, { id: "", title, keys });
  return Array.from(groups, ([title, rows]) => ({ title, rows }));
}

function closeOnEscape(event: React.KeyboardEvent): void {
  if (event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  closeDialog(DialogClosedOutcome.ESCAPE);
}

export function KeyboardShortcutsDialog(): React.ReactElement {
  const content = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => content.current?.focus({ preventScroll: true }), []);
  return (
    <DialogFrame style={{ width: 760, maxHeight: "85vh", overflowY: "auto" }}>
      <div
        ref={content}
        data-keyboard-shortcuts="1"
        tabIndex={-1}
        onKeyDown={closeOnEscape}
        style={{ display: "flex", flexDirection: "column", gap: 12, outline: "none" }}
      >
        <div style={small}>KEYBOARD SHORTCUTS</div>
        <div style={columns}>
          {shortcutGroups([...COMMANDS, ...ROLE_KEYS], BOX_KEYS).map((group) => (
            <React.Fragment key={group.title}>
              <div style={groupHead}>{group.title}</div>
              {group.rows.map((row) => (
                <div
                  key={row.id || `${row.title} ${row.keys}`}
                  data-shortcut-row={row.id}
                  data-shortcut-group={group.title}
                  style={{ display: "flex" }}
                >
                  <span style={{ color: "#b9bec5" }}>{row.title}</span>
                  {row.keys && <span style={keycap}>{row.keys}</span>}
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
    </DialogFrame>
  );
}
