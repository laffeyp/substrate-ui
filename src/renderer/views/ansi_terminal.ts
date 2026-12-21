// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Minimal ANSI/CSI parser for the SignInTerminal terminal view.
//
// Handles the subset that opencode's TUI picker + codex/cursor-agent/
// claude login flows actually emit:
//   - SGR (\x1b[<n>[;<n>...]m) — color + bold + reset
//   - Cursor up/down/left/right (\x1b[<n>A/B/C/D), defaults to 1
//   - Cursor absolute position (\x1b[<row>;<col>H, \x1b[H)
//   - Save/restore cursor (\x1b[s / \x1b[u) — best-effort
//   - Erase in line (\x1b[K = to end, \x1b[1K = to start, \x1b[2K = whole)
//   - Erase in display (\x1b[2J = whole, \x1b[J = to end)
//   - Backspace \b, carriage return \r, newline \n, tab \t
//
// The grid grows as rows are used. New content past the last row extends
// the grid. Rendering emits one <div> per row with color spans grouped
// by SGR runs — no fixed rows×cols dimensions.
//
// What this deliberately does NOT do: alternate screen buffer,
// scroll regions, mouse tracking, character sets. Not needed for
// login-shaped TUIs.

export interface Sgr {
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
  reverse?: boolean;
}

interface Cell {
  ch: string;
  sgr: Sgr;
}

const EMPTY_SGR: Sgr = {};

const ANSI_16: string[] = [
  "#212327",
  "#c26058",
  "#7fb3b8",
  "#c9b98e",
  "#82a5c8",
  "#b28dc4",
  "#7fb3b8",
  "#b9bec5",
  "#4a4e55",
  "#e07c73",
  "#94c5ca",
  "#dbcb9d",
  "#9dbfe0",
  "#c9a4de",
  "#94c5ca",
  "#e2e5e9",
];

const hex2 = (v: number) => v.toString(16).padStart(2, "0");
const CUBE = [0, 95, 135, 175, 215, 255];

export function color256(n: number): string | undefined {
  if (!Number.isInteger(n) || n < 0 || n > 255) return undefined;
  if (n < 16) return ANSI_16[n];
  if (n < 232) {
    const c = n - 16;
    return (
      "#" + hex2(CUBE[Math.floor(c / 36)]) + hex2(CUBE[Math.floor(c / 6) % 6]) + hex2(CUBE[c % 6])
    );
  }
  const grey = 8 + 10 * (n - 232);
  return "#" + hex2(grey) + hex2(grey) + hex2(grey);
}

function sgrColor(n: number, kind: "fg" | "bg"): string | undefined {
  if (n === 39 && kind === "fg") return undefined;
  if (n === 49 && kind === "bg") return undefined;
  if (n >= 30 && n <= 37) return ANSI_16[n - 30];
  if (n >= 90 && n <= 97) return ANSI_16[8 + (n - 90)];
  if (n >= 40 && n <= 47) return ANSI_16[n - 40];
  if (n >= 100 && n <= 107) return ANSI_16[8 + (n - 100)];
  return undefined;
}

export class AnsiTerminal {
  private grid: Cell[][] = [[]];
  private row = 0;
  private col = 0;
  private sgr: Sgr = EMPTY_SGR;
  private savedRow = 0;
  private savedCol = 0;
  private pending = "";

  write(input: string): void {
    const text = this.pending + input;
    this.pending = "";
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === "\x1b") {
        if (i + 1 >= text.length) {
          this.pending = text.slice(i);
          return;
        }
        const next = text[i + 1];
        if (next === "[") {
          let j = i + 2;
          while (j < text.length) {
            const c = text[j];
            if (c && c >= "@" && c <= "~") break;
            j++;
          }
          if (j >= text.length) {
            this.pending = text.slice(i);
            return;
          }
          const body = text.slice(i + 2, j);
          const finalByte = text[j];
          this.applyCsi(body, finalByte);
          i = j + 1;
          continue;
        }
        if (next === "]") {
          const bel = text.indexOf("\x07", i + 2);
          if (bel === -1) {
            this.pending = text.slice(i);
            return;
          }
          i = bel + 1;
          continue;
        }
        i += 2;
        continue;
      }
      if (ch === "\n") {
        this.row++;
        this.ensureRow(this.row);
        i++;
        continue;
      }
      if (ch === "\r") {
        this.col = 0;
        i++;
        continue;
      }
      if (ch === "\b") {
        if (this.col > 0) this.col--;
        i++;
        continue;
      }
      if (ch === "\t") {
        this.col = (Math.floor(this.col / 8) + 1) * 8;
        i++;
        continue;
      }
      this.put(ch);
      i++;
    }
  }

  private applyCsi(body: string, finalByte: string): void {
    const params = body === "" ? [] : body.split(";").map((s) => parseInt(s, 10));
    const n = params[0] ?? 0;
    const n1 = params[0] ?? 1;
    switch (finalByte) {
      case "A":
        this.row = Math.max(0, this.row - n1);
        return;
      case "B":
        this.row = this.row + n1;
        this.ensureRow(this.row);
        return;
      case "C":
        this.col = this.col + n1;
        return;
      case "D":
        this.col = Math.max(0, this.col - n1);
        return;
      case "H":
      case "f": {
        const r = (params[0] ?? 1) - 1;
        const c = (params[1] ?? 1) - 1;
        this.row = Math.max(0, r);
        this.col = Math.max(0, c);
        this.ensureRow(this.row);
        return;
      }
      case "s":
        this.savedRow = this.row;
        this.savedCol = this.col;
        return;
      case "u":
        this.row = this.savedRow;
        this.col = this.savedCol;
        this.ensureRow(this.row);
        return;
      case "K": {
        const line = this.grid[this.row];
        if (n === 0 || params.length === 0) {
          line.length = this.col;
        } else if (n === 1) {
          for (let k = 0; k <= this.col && k < line.length; k++)
            line[k] = { ch: " ", sgr: this.sgr };
        } else if (n === 2) {
          line.length = 0;
        }
        return;
      }
      case "J": {
        if (n === 2) {
          this.grid = [[]];
          this.row = 0;
          this.col = 0;
        } else if (n === 0 || params.length === 0) {
          this.grid[this.row].length = this.col;
          this.grid.length = this.row + 1;
        }
        return;
      }
      case "m": {
        if (params.length === 0) {
          this.sgr = EMPTY_SGR;
          return;
        }
        let next: Sgr = { ...this.sgr };
        for (let k = 0; k < params.length; k++) {
          const p = params[k];
          if (p === 0 || Number.isNaN(p)) {
            next = {};
            continue;
          }
          if (p === 1) {
            next.bold = true;
            continue;
          }
          if (p === 2) {
            next.dim = true;
            continue;
          }
          if (p === 7) {
            next.reverse = true;
            continue;
          }
          if (p === 22) {
            next.bold = false;
            next.dim = false;
            continue;
          }
          if (p === 27) {
            next.reverse = false;
            continue;
          }
          if (p === 38 && params[k + 1] === 5) {
            const col = params[k + 2];
            if (typeof col === "number") next.fg = color256(col) ?? next.fg;
            k += 2;
            continue;
          }
          if (p === 48 && params[k + 1] === 5) {
            const col = params[k + 2];
            if (typeof col === "number") next.bg = color256(col) ?? next.bg;
            k += 2;
            continue;
          }
          if ((p === 38 || p === 48) && params[k + 1] === 2) {
            const [red, green, blue] = [params[k + 2], params[k + 3], params[k + 4]];
            if ([red, green, blue].every((v) => Number.isInteger(v) && v >= 0 && v <= 255)) {
              const rgb = "#" + hex2(red) + hex2(green) + hex2(blue);
              if (p === 38) next.fg = rgb;
              else next.bg = rgb;
            }
            k += 4;
            continue;
          }
          const fg = sgrColor(p, "fg");
          if (fg !== undefined || p === 39) {
            next.fg = fg;
            continue;
          }
          const bg = sgrColor(p, "bg");
          if (bg !== undefined || p === 49) {
            next.bg = bg;
            continue;
          }
        }
        this.sgr = next;
        return;
      }
      default:
        return;
    }
  }

  private put(ch: string): void {
    this.ensureRow(this.row);
    const line = this.grid[this.row];
    while (line.length < this.col) line.push({ ch: " ", sgr: EMPTY_SGR });
    line[this.col] = { ch, sgr: this.sgr };
    this.col++;
  }

  private ensureRow(r: number): void {
    while (this.grid.length <= r) this.grid.push([]);
  }

  reset(): void {
    this.grid = [[]];
    this.row = 0;
    this.col = 0;
    this.sgr = EMPTY_SGR;
    this.pending = "";
  }

  snapshot(): {
    rows: { runs: { text: string; sgr: Sgr }[] }[];
    cursor: { row: number; col: number };
  } {
    const rows = this.grid.map((line) => {
      if (line.length === 0) return { runs: [{ text: "", sgr: EMPTY_SGR }] };
      const runs: { text: string; sgr: Sgr }[] = [];
      let current: { text: string; sgr: Sgr } = { text: "", sgr: line[0]?.sgr ?? EMPTY_SGR };
      for (const cell of line) {
        const c = cell ?? { ch: " ", sgr: EMPTY_SGR };
        if (sgrEquals(c.sgr, current.sgr)) current.text += c.ch;
        else {
          runs.push(current);
          current = { text: c.ch, sgr: c.sgr };
        }
      }
      runs.push(current);
      return { runs };
    });
    return { rows, cursor: { row: this.row, col: this.col } };
  }
}

function sgrEquals(a: Sgr, b: Sgr): boolean {
  return (
    a.fg === b.fg &&
    a.bg === b.bg &&
    !!a.bold === !!b.bold &&
    !!a.dim === !!b.dim &&
    !!a.reverse === !!b.reverse
  );
}

export function keyToBytes(ev: KeyboardEvent): string | null {
  if (ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key.length === 1) {
    const c = ev.key.toLowerCase().charCodeAt(0);
    if (c >= 97 && c <= 122) return String.fromCharCode(c - 96);
  }
  switch (ev.key) {
    case "ArrowUp":
      return "\x1b[A";
    case "ArrowDown":
      return "\x1b[B";
    case "ArrowRight":
      return "\x1b[C";
    case "ArrowLeft":
      return "\x1b[D";
    case "Home":
      return "\x1b[H";
    case "End":
      return "\x1b[F";
    case "PageUp":
      return "\x1b[5~";
    case "PageDown":
      return "\x1b[6~";
    case "Enter":
      return "\r";
    case "Backspace":
      return "\x7f";
    case "Delete":
      return "\x1b[3~";
    case "Tab":
      return "\t";
    case "Escape":
      return "\x1b";
    default:
      if (ev.key.length === 1 && !ev.metaKey) return ev.key;
      return null;
  }
}
