// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A tool card's text, formatted (sprint 505; roadmap 2026-11-14-editor-features r4 E7). Code is
// parsed with the language the editor gives a file of that name (`@codemirror/language-data`, as
// `editor/EditorCentre.tsx` picks it) and drawn with `@lezer/highlight`'s `highlightCode`, once per
// text, in the editor's palette (`--syntax-<class>`, set by `transcriptVars` on each transcript
// container). A read's line numbers sit in a dim gutter. Text with escapes is drawn through the
// login card's terminal model (`ansi.ts`), its colours kept. The parse runs when the text lands,
// not on each draw: results are kept by text, since a card unmounts and mounts again when the view
// changes.

import * as React from "react";
import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { highlightCode, tagHighlighter, tags as t } from "@lezer/highlight";
import { AnsiTerminal, type Sgr } from "../ansi_terminal";
import {
  grepLines,
  type GrepRow,
  jsonText,
  needsTerminal,
  splitNumbered,
  type TextFormat,
} from "./tool_text_format";

/** Text past this many characters is drawn plain: a parse of it would hold the window. */
const HIGHLIGHT_MAX = 200_000;

/** The classes of `editor/EditorCentre.tsx` `highlightFor`, each a `--syntax-<class>` colour. */
const CLASSES = tagHighlighter([
  { tag: t.comment, class: "comment" },
  { tag: [t.keyword, t.modifier, t.self], class: "keyword" },
  { tag: [t.string, t.special(t.string), t.character, t.regexp], class: "string" },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit, t.escape], class: "number" },
  { tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)], class: "type" },
  {
    tag: [
      t.definition(t.variableName),
      t.function(t.variableName),
      t.definition(t.function(t.variableName)),
      t.labelName,
    ],
    class: "name",
  },
  { tag: [t.propertyName, t.attributeName], class: "property" },
  { tag: [t.meta, t.annotation, t.processingInstruction], class: "meta" },
  { tag: [t.punctuation, t.bracket, t.operator, t.separator], class: "punctuation" },
  { tag: [t.heading, t.link, t.url], class: "keyword" },
]);

/** The fallbacks are sprint 481's palette, for a container that sets no variables. */
const FALLBACK: Record<string, string> = {
  comment: "#62676f",
  keyword: "#7da3ca",
  string: "#c7ade6",
  number: "#d496c3",
  type: "#b0bbd2",
  name: "#e8eaee",
  property: "#b9bec5",
  meta: "#948dc5",
  punctuation: "#8a9099",
};
const colour = (cls: string) => `var(--syntax-${cls}, ${FALLBACK[cls]})`;

type Token = { t: string; cls?: string };
type Drawn = { key: string; lang: string | null; lines: Token[][] };

const CACHE = new Map<string, Drawn>();
const remember = (key: string, drawn: Drawn) => {
  if (CACHE.size > 300) CACHE.delete(CACHE.keys().next().value as string);
  CACHE.set(key, drawn);
};

/** The language description for a format: a file's by its name, shell's, JSON's; null for plain
 * text. */
function descOf(format: TextFormat): LanguageDescription | null {
  const name =
    format.kind === "code"
      ? format.path.slice(format.path.lastIndexOf("/") + 1)
      : format.kind === "shell"
        ? "x.sh"
        : format.kind === "json"
          ? "x.json"
          : null;
  return name ? LanguageDescription.matchFilename(languages, name) : null;
}

function plainLines(text: string): Token[][] {
  return text.split("\n").map((l) => [{ t: l }]);
}

/** Parses per text, for gates (sprint 512: a reply's block is parsed once, not per streamed chunk).
 */
const PARSES = ((
  globalThis as unknown as Record<string, Record<string, number>>
).__substrateCodeParses ??= {});

async function highlight(code: string, desc: LanguageDescription): Promise<Token[][]> {
  PARSES[code] = (PARSES[code] ?? 0) + 1;
  const support = desc.support ?? (await desc.load());
  const tree = support.language.parser.parse(code);
  const lines: Token[][] = [[]];
  highlightCode(
    code,
    tree,
    CLASSES,
    (text, classes) => {
      lines[lines.length - 1].push(classes ? { t: text, cls: classes.split(" ")[0] } : { t: text });
    },
    () => {
      lines.push([]);
    },
  );
  return lines;
}

/** Text drawn through the terminal model: its colours kept, carriage returns and cursor moves
 * applied. */
export function TerminalText({ text }: { text: string }): React.ReactElement {
  const rows = React.useMemo(() => {
    const term = new AnsiTerminal();
    term.write(text.replace(/\r?\n/g, "\r\n"));
    return term.snapshot().rows;
  }, [text]);
  const style = (s: Sgr): React.CSSProperties => ({
    color: s.fg,
    background: s.bg,
    fontWeight: s.bold ? 600 : undefined,
    opacity: s.dim ? 0.6 : undefined,
  });
  return (
    <div data-tool-text="terminal">
      {rows.map((row, i) => (
        <div key={i} style={{ minHeight: "1.7em" }}>
          {row.runs.map((run, j) => (
            <span key={j} style={style(run.sgr)}>
              {run.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** `code`'s tokens in `format`: plain until its parse lands, then highlighted; kept by text across
 * remounts. */
function useDrawn(code: string, format: TextFormat, named?: LanguageDescription | null): Drawn {
  const desc = code.length > HIGHLIGHT_MAX ? null : named !== undefined ? named : descOf(format);
  const key = `${desc?.name ?? "-"}\u0000${code}`;
  const [made, setDrawn] = React.useState<Drawn | null>(() => CACHE.get(key) ?? null);
  // A drawing made for other text is never shown: until this text's parse lands, it is drawn plain.
  const drawn =
    made && made.key === key
      ? made
      : (CACHE.get(key) ?? { key, lang: null, lines: plainLines(code) });
  React.useEffect(() => {
    const kept = CACHE.get(key);
    if (kept) {
      setDrawn(kept);
      return;
    }
    if (!desc) return;
    let live = true;
    highlight(code, desc).then(
      (lines) => {
        const next = { key, lang: desc.name, lines };
        remember(key, next);
        if (live) setDrawn(next);
      },
      () => {
        /* no parser: the text stays plain */
      },
    );
    return () => {
      live = false;
    };
  }, [key]);
  return drawn;
}

const tokenSpan = (tok: Token, j: number) =>
  tok.cls ? (
    <span
      key={j}
      data-tk={tok.cls}
      style={{ color: colour(tok.cls), fontStyle: tok.cls === "comment" ? "italic" : undefined }}
    >
      {tok.t}
    </span>
  ) : (
    <span key={j}>{tok.t}</span>
  );

/** A closed card's summary text (sprint 509), inline so the summary's three-line clamp holds: a
 *  shell command in the editor's palette, a path with its folders dim and its name bright, anything
 *  else in the preview's grey. */
export function SummaryText({
  text,
  format,
}: {
  text: string;
  format: "shell" | "path" | "text";
}): React.ReactElement {
  const drawn = useDrawn(text, format === "shell" ? { kind: "shell" } : { kind: "text" });
  if (format === "path") {
    const cut = text.lastIndexOf("/") + 1;
    return (
      <span data-tool-summary-text="path">
        <span data-tk="dir" style={{ color: "#62676f" }}>
          {text.slice(0, cut)}
        </span>
        <span data-tk="file" style={{ color: "#e2e5e9" }}>
          {text.slice(cut)}
        </span>
      </span>
    );
  }
  return (
    <span
      data-tool-summary-text={format}
      data-tool-lang={drawn.lang ?? ""}
      style={{ color: format === "shell" ? "#d7dade" : "#b9bec5" }}
    >
      {drawn.lines.map((line, i) => (
        <React.Fragment key={i}>
          {i ? "\n" : null}
          {line.map(tokenSpan)}
        </React.Fragment>
      ))}
    </span>
  );
}

/** The editor's change colours (`editor/EditorCentre.tsx`): an added line's teal +, a removed line
 * in red (D7). */
const ADDED = "#7fb3b8";
const REMOVED = "#c26058";
const DIM = "#62676f";
const ROW: React.CSSProperties = { display: "flex", minHeight: "1.7em" };
const MARK: React.CSSProperties = { flex: "none", width: "1.4em", userSelect: "none" };

type DiffLine = { sign: "+" | "-" | " " | "h" | "@"; text: string };

/** A diff split by file, so each file's lines are parsed in that file's language. */
function diffFiles(text: string): { path: string | null; lines: DiffLine[] }[] {
  const files: { path: string | null; lines: DiffLine[] }[] = [{ path: null, lines: [] }];
  for (const raw of text.replace(/\n$/, "").split("\n")) {
    if (/^diff --git |^diff -/.test(raw) && files[files.length - 1].lines.length)
      files.push({ path: null, lines: [] });
    const cur = files[files.length - 1];
    const plus = /^\+\+\+ (?:b\/)?(.*)$/.exec(raw);
    if (plus && plus[1] !== "/dev/null") cur.path = plus[1];
    else if (/^--- (?:a\/)?/.test(raw) && !cur.path) {
      const m = /^--- (?:a\/)?(.*)$/.exec(raw);
      if (m && m[1] !== "/dev/null") cur.path = m[1];
    }
    const sign: DiffLine["sign"] =
      /^(diff |index |--- |\+\+\+ |new file|deleted file|similarity|rename |commit |Author:|Date:)/.test(
        raw,
      )
        ? "h"
        : raw.startsWith("@@")
          ? "@"
          : raw.startsWith("+")
            ? "+"
            : raw.startsWith("-")
              ? "-"
              : " ";
    cur.lines.push({ sign, text: sign === "h" || sign === "@" ? raw : raw.slice(1) });
  }
  return files;
}

/** One file of a diff: its changed and context lines highlighted in its language, a teal + or a red
 *  − in a mark column; a removed line in red, as the editor draws one; headers dim, hunk headers in
 *  the meta colour. */
function DiffFile({ path, lines }: { path: string | null; lines: DiffLine[] }): React.ReactElement {
  const body = lines.filter((l) => l.sign !== "h" && l.sign !== "@");
  const drawn = useDrawn(
    body.map((l) => l.text).join("\n"),
    path ? { kind: "code", path } : { kind: "text" },
  );
  let at = 0;
  return (
    <div data-diff-file={path ?? ""} data-tool-lang={drawn.lang ?? ""}>
      {lines.map((l, i) => {
        if (l.sign === "h")
          return (
            <div key={i} data-diff="header" style={{ ...ROW, color: DIM }}>
              {l.text}
            </div>
          );
        if (l.sign === "@")
          return (
            <div key={i} data-diff="hunk" style={{ ...ROW, color: colour("meta") }}>
              {l.text}
            </div>
          );
        const toks = drawn.lines[at++] ?? [{ t: l.text }];
        const mark =
          l.sign === "+" ? (
            <span data-diff-mark="+" style={{ ...MARK, color: ADDED }}>
              +
            </span>
          ) : l.sign === "-" ? (
            <span data-diff-mark="-" style={{ ...MARK, color: REMOVED }}>
              −
            </span>
          ) : (
            <span style={MARK} />
          );
        return (
          <div
            key={i}
            data-diff={l.sign === "+" ? "added" : l.sign === "-" ? "removed" : "context"}
            style={ROW}
          >
            {mark}
            <span style={{ minWidth: 0, color: l.sign === "-" ? REMOVED : undefined }}>
              {l.sign === "-" ? toks.map((tok) => tok.t).join("") : toks.map(tokenSpan)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Grep hits of one file in a row: the matched text highlighted in that file's language. */
function GrepRun({ rows }: { rows: GrepRow[] }): React.ReactElement {
  const drawn = useDrawn(
    rows.map((r) => r.text).join("\n"),
    rows[0].file ? { kind: "code", path: rows[0].file } : { kind: "text" },
  );
  return (
    <>
      {rows.map((r, i) => (
        <div key={i} data-grep={r.file ? "hit" : "other"} style={ROW}>
          {r.path ? (
            <span data-grep-path="1" style={{ flex: "none", color: DIM, whiteSpace: "pre" }}>
              {r.path}
            </span>
          ) : null}
          {r.path && r.line ? (
            <span data-grep-line="1" style={{ flex: "none", color: "#4a4e55" }}>
              {r.sep}
              {r.line}
            </span>
          ) : null}
          {/* One file searched: its line numbers in a gutter, as a read draws them. */}
          {!r.path && r.line ? (
            <span
              data-grep-line="1"
              data-tool-gutter="1"
              style={{
                flex: "none",
                width: "3.5em",
                textAlign: "right",
                color: "#4a4e55",
                userSelect: "none",
              }}
            >
              {r.line}
            </span>
          ) : null}
          {r.file ? (
            <span
              style={{
                flex: "none",
                color: "#4a4e55",
                paddingRight: 8,
                paddingLeft: r.path ? 0 : 2,
              }}
            >
              {r.path ? r.sep : r.sep === "-" ? " " : ""}
            </span>
          ) : null}
          <span style={{ minWidth: 0 }}>
            {r.file ? (drawn.lines[i] ?? [{ t: r.text }]).map(tokenSpan) : r.text}
          </span>
        </div>
      ))}
    </>
  );
}

/** One piece of a tool card's text, drawn in its format. */
export function ToolText({
  text,
  format,
}: {
  text: string;
  format: TextFormat;
}): React.ReactElement {
  const numbered = format.kind === "code" ? splitNumbered(text) : null;
  const code = format.kind === "json" ? (jsonText(text) ?? text) : numbered ? numbered.code : text;
  const drawn = useDrawn(code, format);
  if (format.kind === "text" && needsTerminal(text)) return <TerminalText text={text} />;
  // Sprint 510: a diff by file, grep hits by run of one file.
  if (format.kind === "diff") {
    return (
      <div
        data-tool-text="diff"
        style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", color: "#d7dade" }}
      >
        {diffFiles(text).map((f, i) => (
          <DiffFile key={i} path={f.path} lines={f.lines} />
        ))}
      </div>
    );
  }
  const hits = format.kind === "grep" ? grepLines(text, format.file) : null;
  if (hits) {
    const runs: (typeof hits)[] = [];
    for (const hit of hits) {
      const last = runs[runs.length - 1];
      if (last && last[0].file === hit.file) last.push(hit);
      else runs.push([hit]);
    }
    return (
      <div
        data-tool-text="grep"
        style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", color: "#d7dade" }}
      >
        {runs.map((r, i) => (
          <GrepRun key={i} rows={r} />
        ))}
      </div>
    );
  }
  return (
    <div
      data-tool-text={format.kind}
      data-tool-lang={drawn.lang ?? ""}
      style={{
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        color: format.kind === "text" ? undefined : "#d7dade",
      }}
    >
      {drawn.lines.map((line, i) => (
        <div key={i} style={{ display: "flex", minHeight: "1.7em" }}>
          {numbered ? (
            <span
              data-tool-gutter="1"
              style={{
                flex: "none",
                width: "3.5em",
                textAlign: "right",
                paddingRight: 10,
                color: "#4a4e55",
                userSelect: "none",
              }}
            >
              {numbered.numbers[i]}
            </span>
          ) : null}
          <span style={{ minWidth: 0 }}>{line.map(tokenSpan)}</span>
        </div>
      ))}
    </div>
  );
}

/** A fenced block in a reply (sprint 512; the Architect, 2026-11-15: "Each block may highlight once
 *  its closing fence arrives, but it must be built in the correct format while that happens"). The
 *  box, label, font and wrap are the reply's own and do not change; the text is one `pre`, plain
 *  while the fence is open and coloured once it closes, so no line moves when the colours land. The
 *  fence's language is named as the editor names one (`c++`, `sh`, `ts`). */
export function ReplyCode({
  text,
  lang,
  closed,
}: {
  text: string;
  lang: string;
  closed: boolean;
}): React.ReactElement {
  const desc = React.useMemo(
    () => (closed && lang ? LanguageDescription.matchLanguageName(languages, lang, true) : null),
    [closed, lang],
  );
  const drawn = useDrawn(text, { kind: "text" }, desc);
  return (
    <pre
      data-reply-code={lang || "1"}
      data-closed={closed ? "1" : "0"}
      data-tool-lang={drawn.lang ?? ""}
      style={{ margin: 0, whiteSpace: "pre-wrap", font: "inherit", color: "inherit" }}
    >
      {drawn.lang
        ? drawn.lines.map((line, i) => (
            <React.Fragment key={i}>
              {i ? "\n" : null}
              {line.map(tokenSpan)}
            </React.Fragment>
          ))
        : text}
    </pre>
  );
}
