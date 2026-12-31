// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The command palette: a typed line and the commands it leaves, over the focused pane, as the
// canvas's "Command palette" artboard draws it. In a view with no pane of its own to measure, the
// area between the top bar and the footer is the pane.

import * as React from "react";
import type { Command } from "../../shared/commands";
import { keySymbols, MENU_NAMES, paletteRows } from "./command_palette";
import { MENU_ROWS } from "./input/slash_menu";

interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
}

const WIDTH = 520;
const BELOW_PANE_TOP = 28;
const ROW_HEIGHT = "calc(2.1em + 2px)";

const layer: React.CSSProperties = { position: "fixed", inset: 0, zIndex: 50 };
const box: React.CSSProperties = {
  position: "absolute",
  width: WIDTH,
  background: "#26292e",
  border: "1px solid rgba(255,255,255,.09)",
  borderRadius: 10,
  boxShadow: "0 18px 48px rgba(0,0,0,.5)",
  boxSizing: "border-box",
  overflow: "hidden",
  fontSize: 11.5,
};
const typedLine: React.CSSProperties = {
  display: "flex",
  gap: 10,
  alignItems: "center",
  padding: "10px 14px",
  borderBottom: "1px solid rgba(255,255,255,.07)",
};
const input: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  background: "transparent",
  border: "none",
  outline: "none",
  color: "#e2e5e9",
  caretColor: "#82a5c8",
  font: "inherit",
  padding: 0,
};
const keyBox: React.CSSProperties = {
  color: "#9aa0a8",
  background: "#1a1c20",
  border: "1px solid rgba(255,255,255,.08)",
  borderRadius: 4,
  padding: "0 7px",
};

function paneArea(paneId: number): Area {
  const pane = document.querySelector(`[data-pane="${paneId}"]`);
  if (pane) return pane.getBoundingClientRect();
  const top = document.querySelector("[data-top-bar]")?.getBoundingClientRect().bottom ?? 0;
  const footer = document.querySelector("[data-footer]")?.getBoundingClientRect().top;
  return { left: 0, top, width: window.innerWidth, height: (footer ?? window.innerHeight) - top };
}

function usePaneArea(paneId: number): Area {
  const [area, setArea] = React.useState(() => paneArea(paneId));
  React.useEffect(() => {
    const place = () => setArea(paneArea(paneId));
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [paneId]);
  return area;
}

function Row({
  command,
  isLit,
  rowRef,
  onRun,
}: {
  command: Command;
  isLit: boolean;
  rowRef: React.Ref<HTMLDivElement> | undefined;
  onRun: (id: string) => void;
}): React.ReactElement {
  return (
    <div
      ref={rowRef}
      data-palette-row={command.id}
      data-lit={isLit ? "1" : "0"}
      onClick={() => onRun(command.id)}
      style={{
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "0 14px",
        height: ROW_HEIGHT,
        lineHeight: 2.1,
        whiteSpace: "nowrap",
        background: isLit ? "#2e3138" : "transparent",
      }}
    >
      <span style={{ color: "#62676f", width: 58, flex: "none" }}>{MENU_NAMES[command.menu]}</span>
      <span style={{ flex: 1, color: isLit ? "#e2e5e9" : "#b9bec5" }}>{command.title}</span>
      {command.accelerator && <span style={keyBox}>{keySymbols(command.accelerator)}</span>}
    </div>
  );
}

export function CommandPalette({
  paneId,
  commands,
  onRun,
  onEscape,
  onOutside,
}: {
  paneId: number;
  commands: readonly Command[];
  onRun: (id: string) => void;
  onEscape: () => void;
  onOutside: () => void;
}): React.ReactElement {
  const [typed, setTyped] = React.useState("");
  const [lit, setLit] = React.useState(0);
  const area = usePaneArea(paneId);
  const litRow = React.useRef<HTMLDivElement>(null);
  const rows = paletteRows(commands, typed);
  React.useLayoutEffect(() => {
    litRow.current?.scrollIntoView({ block: "nearest" });
  }, [lit, typed]);

  const keys = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onEscape();
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const next = lit + (event.key === "ArrowDown" ? 1 : -1);
      setLit(Math.max(0, Math.min(next, rows.length - 1)));
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      const command = rows[lit];
      if (command) onRun(command.id);
    }
  };
  const centred = area.left + area.width / 2 - WIDTH / 2;
  const left = Math.max(0, Math.min(centred, window.innerWidth - WIDTH));

  return (
    <div onClick={onOutside} style={layer}>
      <div
        data-palette-dim="1"
        style={{ position: "absolute", ...areaStyle(area), background: "rgba(13,16,19,.55)" }}
      />
      <div
        data-command-palette="1"
        onClick={(event) => event.stopPropagation()}
        onMouseDown={(event) => {
          if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
        }}
        style={{ ...box, left, top: area.top + BELOW_PANE_TOP }}
      >
        <div style={typedLine}>
          <span style={{ color: "#82a5c8" }}>›</span>
          <input
            autoFocus
            data-palette-input="1"
            value={typed}
            spellCheck={false}
            onChange={(event) => {
              setTyped(event.target.value);
              setLit(0);
            }}
            onKeyDown={keys}
            style={input}
          />
          <span style={{ color: "#62676f", fontSize: 10.5 }}>↑↓ · ↵ runs · esc</span>
        </div>
        <div style={{ padding: "5px 0" }}>
          <div
            data-palette-list="1"
            style={{ maxHeight: `calc(${MENU_ROWS} * ${ROW_HEIGHT})`, overflowY: "auto" }}
          >
            {rows.map((command, at) => (
              <Row
                key={command.id}
                command={command}
                isLit={at === lit}
                rowRef={at === lit ? litRow : undefined}
                onRun={onRun}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const areaStyle = ({ left, top, width, height }: Area): React.CSSProperties => ({
  left,
  top,
  width,
  height,
});
