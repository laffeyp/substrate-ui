// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// How a tool card draws its text (sprint 505; roadmap 2026-11-14-editor-features r4 E7; the
// Architect, 2026-11-14: "on the insets where we display like the tool output like for bash and all
// that, those aren't properly formatted. Like all code and all text needs to be properly formatted
// in there"). Pure: which language a call's args and its output are in, a read's line-number
// prefixes as a gutter, JSON, and which text the terminal model draws.

export type TextFormat =
  | { kind: "code"; path: string }
  | { kind: "shell" }
  | { kind: "json" }
  | { kind: "diff" }
  | { kind: "grep"; file?: string }
  | { kind: "text" };

const READS = new Set(["read_file", "Read", "NotebookRead"]);
const WRITES = new Set(["write_file", "Write"]);
const EDITS = new Set(["edit_file", "Edit", "MultiEdit"]);
const SHELLS = new Set(["bash", "Bash"]);
const PATH_KEYS = ["file_path", "path", "notebook_path"];
const BODY_KEYS = new Set(["content", "text", "search", "replace", "old_string", "new_string"]);

export function splitArg(arg: string): { key: string | null; value: string } {
  const m = /^([a-z_][a-z0-9_]*)=([\s\S]*)$/i.exec(arg);
  return m ? { key: m[1], value: m[2] } : { key: null, value: arg };
}

export function pathOf(toolName: string, args: readonly string[]): string | null {
  for (const a of args) {
    const { key, value } = splitArg(a);
    if (key && PATH_KEYS.includes(key)) return value;
  }
  if (
    (READS.has(toolName) || WRITES.has(toolName) || EDITS.has(toolName)) &&
    args.length &&
    splitArg(args[0]).key === null
  )
    return args[0];
  return null;
}

export function argFormat(toolName: string, args: readonly string[], index: number): TextFormat {
  const { key } = splitArg(args[index] ?? "");
  const path = pathOf(toolName, args);
  if (SHELLS.has(toolName) && (key === "command" || (key === null && index === 0)))
    return { kind: "shell" };
  if (path && (WRITES.has(toolName) || EDITS.has(toolName))) {
    const body = key ? BODY_KEYS.has(key) : index > 0;
    if (body) return { kind: "code", path };
  }
  return { kind: "text" };
}

export function outputFormat(
  toolName: string,
  args: readonly string[],
  output: string,
): TextFormat {
  const path = pathOf(toolName, args);
  if (path && READS.has(toolName)) return { kind: "code", path };
  if (SHELLS.has(toolName)) {
    const cmd = args.map(splitArg).find((a) => a.key === "command" || a.key === null);
    const fmt = cmd ? commandFormat(cmd.value) : null;
    if (fmt?.kind === "code")
      return /\.json$/i.test(fmt.path) && jsonText(output) !== null ? { kind: "json" } : fmt;
    if (fmt?.kind === "diff" && isDiff(output)) return fmt;
    if (fmt?.kind === "grep" && grepLines(output, fmt.file) !== null) return fmt;
  }
  if (jsonText(output) !== null) return { kind: "json" };
  return { kind: "text" };
}

export function shellWords(cmd: string): string[] {
  const out: string[] = [];
  const re = /'([^']*)'|"((?:[^"\\]|\\.)*)"|((?:\\.|[^\s'"\\])+)/g;
  let word: string | null = null;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cmd)) !== null) {
    if (m.index > last && /\s/.test(cmd.slice(last, m.index)) && word !== null) {
      out.push(word);
      word = null;
    }
    word = (word ?? "") + (m[1] ?? m[2]?.replace(/\\(.)/g, "$1") ?? m[3].replace(/\\(.)/g, "$1"));
    last = m.index + m[0].length;
  }
  if (word !== null) out.push(word);
  return out;
}

export function formatShellCommand(cmd: string): string {
  let out = "";
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote) {
      out += c;
      if (c === "\\" && quote !== "'" && i + 1 < cmd.length) {
        out += cmd[++i];
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      quote = c;
      out += c;
      continue;
    }
    if (c === "\\" && i + 1 < cmd.length) {
      out += c + cmd[++i];
      continue;
    }
    if (c === "(" || c === "{") {
      depth++;
      out += c;
      continue;
    }
    if ((c === ")" || c === "}") && depth > 0) {
      depth--;
      out += c;
      continue;
    }
    if (depth === 0) {
      if (c === "&" && cmd[i + 1] === "&") {
        out += "&&\n";
        i++;
        while (cmd[i + 1] === " ") i++;
        continue;
      }
      if (c === "|" && cmd[i + 1] === "|") {
        out += "||\n";
        i++;
        while (cmd[i + 1] === " ") i++;
        continue;
      }
      if (c === ";") {
        out += ";\n";
        while (cmd[i + 1] === " ") i++;
        continue;
      }
    }
    out += c;
  }
  return out;
}

const SHOWS: Record<string, Set<string>> = {
  cat: new Set(),
  bat: new Set(["-l", "--language", "-r", "--line-range"]),
  less: new Set(),
  nl: new Set(),
  head: new Set(["-n", "-c"]),
  tail: new Set(["-n", "-c"]),
  sed: new Set(["-e"]),
};
const DIFFS = (words: string[]) =>
  words[0] === "diff" || (words[0] === "git" && ["diff", "show", "log"].includes(words[1] ?? ""));
const GREPS = (words: string[]) =>
  ["grep", "egrep", "rg", "ag"].includes(words[0]) || (words[0] === "git" && words[1] === "grep");

export function commandFormat(cmd: string): TextFormat | null {
  const last =
    cmd
      .split(/&&|\|\||;|\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .pop() ?? "";
  const stages = last.split(/\|(?!\|)/).map((s) => shellWords(s.trim()));
  let file: string | null = null;
  for (const words of stages) {
    while (
      words.length &&
      (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0]) ||
        ["sudo", "command", "env", "time"].includes(words[0]))
    )
      words.shift();
    if (!words.length) continue;
    const name = words[0].slice(words[0].lastIndexOf("/") + 1);
    if (DIFFS([name, ...words.slice(1)])) return { kind: "diff" };
    if (GREPS([name, ...words.slice(1)])) {
      file = null;
      if (words === stages[stages.length - 1]) return grepFormat(words);
      continue;
    }
    const takes = SHOWS[name];
    if (!takes) {
      file = null;
      continue;
    }
    const rest: string[] = [];
    for (let i = 1; i < words.length; i++) {
      const word = words[i];
      if (takes.has(word)) {
        i++;
        continue;
      }
      if (word.startsWith("-")) continue;
      rest.push(word);
    }
    if (name === "sed") rest.shift();
    if (rest.length === 1) file = rest[0];
    else if (rest.length > 1) file = null;
  }
  return file ? { kind: "code", path: file } : null;
}

const GREP_VALUE = new Set([
  "-e",
  "-f",
  "-m",
  "-A",
  "-B",
  "-C",
  "--include",
  "--exclude",
  "--exclude-dir",
  "-g",
  "--glob",
  "-t",
  "--type",
  "--max-count",
  "--context",
]);

function grepFormat(words: string[]): TextFormat {
  const rest: string[] = [];
  let pattern = false,
    recursive = words[0] === "rg" || words[0] === "ag" || words[1] === "grep";
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    if (word === "grep" && i === 1) continue;
    if (GREP_VALUE.has(word)) {
      if (word === "-e" || word === "-f") pattern = true;
      i++;
      continue;
    }
    if (word.startsWith("-")) {
      if (/^-[A-Za-z]*[rR]/.test(word) || word === "--recursive") recursive = true;
      continue;
    }
    rest.push(word);
  }
  if (!pattern) rest.shift();
  return !recursive && rest.length === 1 ? { kind: "grep", file: rest[0] } : { kind: "grep" };
}

export function isDiff(text: string): boolean {
  return /^@@ -\d/m.test(text) || (/^--- /m.test(text) && /^\+\+\+ /m.test(text));
}

export interface GrepRow {
  path: string | null;
  line: string | null;
  sep: string;
  text: string;
  file: string | null;
}

export function grepLines(text: string, file?: string): GrepRow[] | null {
  const rows = text.replace(/\n$/, "").split("\n");
  const out: GrepRow[] = rows.map((r) => {
    if (file) {
      const one = /^(\d+)([:-])(.*)$/.exec(r);
      if (one) return { path: null, line: one[1], sep: one[2], text: one[3], file };
    }
    const m = /^([^\s:(][^:\n]*?)([:-])(\d+)\2(.*)$/.exec(r) ?? null;
    if (m) return { path: m[1], line: m[3], sep: m[2], text: m[4], file: m[1] };
    const p = /^([^\s:][^:\n]*\.[A-Za-z0-9]+):(.*)$/.exec(r);
    if (p) return { path: p[1], line: null, sep: ":", text: p[2], file: p[1] };
    return { path: null, line: null, sep: "", text: r, file: null };
  });
  const filled = out.filter((row) => row.text.length || row.file);
  const hits = out.filter((row) => row.file).length;
  if (!hits || hits * 5 < filled.filter((row) => row.text !== "--").length * 4) return null;
  return out;
}

export function splitNumbered(text: string): { numbers: string[]; code: string } | null {
  const lines = text.split("\n");
  const re = /^\s*(\d+)(?:→|\t)/;
  const filled = lines.filter((l) => l.length);
  if (filled.length < 2 || filled.filter((l) => re.test(l)).length * 5 < filled.length * 4)
    return null;
  const numbers: string[] = [];
  const code: string[] = [];
  for (const line of lines) {
    const m = re.exec(line);
    numbers.push(m ? m[1] : "");
    code.push(m ? line.slice(m[0].length) : line);
  }
  return { numbers, code: code.join("\n") };
}

export function jsonText(text: string): string | null {
  const t = text.trim();
  if (!(t.startsWith("{") && t.endsWith("}")) && !(t.startsWith("[") && t.endsWith("]")))
    return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;
  return t.includes("\n") ? t : JSON.stringify(parsed, null, 2);
}

export function needsTerminal(text: string): boolean {
  return /[\x1b\r\b]/.test(text);
}

export function shellResult(
  toolName: string,
  output: string,
): { exit: number | null; stdout: string; stderr: string } | null {
  if (!SHELLS.has(toolName)) return null;
  const t = output.trim();
  if (!t.startsWith("{")) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const r = parsed as Record<string, unknown>;
  if (typeof r.stdout !== "string" && typeof r.stderr !== "string") return null;
  return {
    exit: typeof r.exit === "number" ? r.exit : null,
    stdout: typeof r.stdout === "string" ? r.stdout : "",
    stderr: typeof r.stderr === "string" ? r.stderr : "",
  };
}

export function summaryOf(
  toolName: string,
  args: readonly string[],
): { text: string; format: "shell" | "path" | "text" } {
  if (SHELLS.has(toolName)) {
    const cmd = args.map(splitArg).find((a) => a.key === "command" || a.key === null);
    if (cmd) return { text: cmd.value, format: "shell" };
  }
  const path =
    READS.has(toolName) || WRITES.has(toolName) || EDITS.has(toolName)
      ? pathOf(toolName, args)
      : null;
  if (path) return { text: path, format: "path" };
  const pattern = args.map(splitArg).find((a) => a.key === "pattern");
  if (pattern) return { text: pattern.value, format: "text" };
  return { text: args.length ? splitArg(args[0]).value : "", format: "text" };
}
