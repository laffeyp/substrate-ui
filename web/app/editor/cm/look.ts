// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The code's look in CodeMirror: colours, languages, highlighting, theme and the compartments a
// buffer is built with.

import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { EditorView, highlightSpecialChars } from "@codemirror/view";
import { highlightSelectionMatches } from "@codemirror/search";
import { HighlightStyle, LanguageDescription, syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { tags as t } from "@lezer/highlight";
import {
  LOOK,
  SYNTAX_GHOST,
  type Look,
  type Scheme,
  type Syntax,
} from "../../../surface/appearance/look";

export const ACCENT = "#82a5c8";
export const ADDED = "#7fb3b8";
const REMOVED = "#c26058";

/** A file's language, picked by its name, by extension or whole name (`Dockerfile`), from
 *  `@codemirror/language-data`'s descriptions; null when none matches, and the file is plain text.
 *  Its parser loads the first time a file of it opens (`load()`, a chunk of its own). */
export function languageOf(path: string): LanguageDescription | null {
  return LanguageDescription.matchFilename(languages, path.slice(path.lastIndexOf("/") + 1));
}

/** The code's highlighting for a look's palette (the colours come from
 *  `surface/appearance/look.ts`): hues a person tells apart, with no green, no yellow and red for
 *  failure only, each readable on the look's ground (`#1a1c20` under `new`). A style on a parent
 *  tag applies to its children (@lezer/highlight), so `t.keyword` covers control, definition,
 *  module and operator keywords. */
const highlightFor = (c: Syntax) =>
  HighlightStyle.define([
    { tag: t.comment, color: c.comment, fontStyle: "italic" },
    { tag: [t.keyword, t.modifier, t.self], color: c.keyword },
    { tag: [t.string, t.special(t.string), t.character, t.regexp], color: c.string },
    { tag: [t.number, t.bool, t.null, t.atom, t.unit, t.escape], color: c.number },
    { tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)], color: c.type },
    {
      tag: [
        t.definition(t.variableName),
        t.function(t.variableName),
        t.definition(t.function(t.variableName)),
        t.labelName,
      ],
      color: c.name,
    },
    { tag: [t.propertyName, t.attributeName], color: c.property },
    { tag: [t.meta, t.annotation, t.processingInstruction], color: c.meta },
    { tag: [t.punctuation, t.bracket, t.operator, t.separator], color: c.punctuation },
    { tag: t.heading, color: c.keyword, fontWeight: "bold" },
    { tag: [t.link, t.url], color: c.keyword, textDecoration: "underline" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strong, fontWeight: "bold" },
  ]);

export const THEME = EditorView.theme(
  {
    "&": { height: "100%", color: "#d7dade", fontSize: "13px" },
    ".cm-scroller": {
      fontFamily: "ui-monospace,'SF Mono',Menlo,Consolas,monospace",
      paddingTop: "12px",
    },
    ".cm-gutters": { border: "none", color: "#62676f" },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 12px 0 20px", minWidth: "28px" },
    ".cm-content": { caretColor: ACCENT },
    // An added line keeps its syntax colours; the change gutter's teal + marks it. `.cm-added` is
    // the line's mark for the gutter and the gates.
    ".cm-change-gutter .cm-gutterElement": { width: "14px", textAlign: "center" },
    // A removed line is not the buffer's text, so the browser's own selection never takes it.
    ".cm-removed": { color: REMOVED, paddingLeft: "6px", whiteSpace: "pre", userSelect: "none" },
    "&.cm-focused": { outline: "none" },
    // Find matches in the accent, the current one stronger.
    ".cm-find-match": { backgroundColor: "rgba(130,165,200,.22)", borderRadius: "2px" },
    // The selection's other occurrences, softer than find's matches.
    ".cm-selectionMatch": { backgroundColor: "rgba(130,165,200,.14)", borderRadius: "2px" },
    ".cm-find-scope": { backgroundColor: "rgba(130,165,200,.07)" },
    ".cm-find-current": { backgroundColor: "rgba(130,165,200,.5)" },
    // A session edit in flight, its lines edged in the accent.
    ".cm-follow": {
      boxShadow: `inset 2px 0 0 ${ACCENT}`,
      backgroundColor: "rgba(130,165,200,.08)",
    },
    // vim's block cursor in the one UI accent; the package draws it pink, which here reads as a
    // removal. Its text takes the look's ground in `lookTheme`.
    ".cm-fat-cursor": { background: `${ACCENT} !important` },
    "&:not(.cm-focused) .cm-fat-cursor": {
      background: "none !important",
      outline: `solid 1px ${ACCENT} !important`,
      color: "transparent !important",
    },
  },
  { dark: true },
);

/** A buffer the person reads but cannot change (a file the server reads as `read_only`). */
export const READ_ONLY: Extension[] = [EditorState.readOnly.of(true)];
/** A file that is not text, in its text form, is every byte one character (Latin-1). Lines split
 *  only at `\n`, so a `\r` byte stays in the doc (`EditorState.lineSeparator`); control bytes draw
 *  as markers (`highlightSpecialChars`). */
export const BYTE_TEXT: Extension[] = [EditorState.lineSeparator.of("\n"), highlightSpecialChars()];

/** The binding part of every buffer: module-wide, so a kept buffer reconfigures in a new centre. */
export const CONF = {
  binding: new Compartment(),
  language: new Compartment(),
  look: new Compartment(),
  matches: new Compartment(),
};
/** In code, a selection highlights its other occurrences in view (`@codemirror/search`'s
 *  highlightSelectionMatches: the visible lines, at most 100); not in Markdown or plain text, nor
 *  with the setting off. */
const PROSE = new Set(["Markdown"]);
export const matchesFor = (on: boolean, lang: string | null) =>
  on && lang && !PROSE.has(lang) ? highlightSelectionMatches() : [];
/** The code's highlighting for each look. */
const HIGHLIGHTS: Record<Look, ReturnType<typeof highlightFor>> = {
  new: highlightFor(LOOK.new.syntax),
  original: highlightFor(LOOK.original.syntax),
};
/** Ghost: the same notes in greys, whatever the look. */
const GHOST = highlightFor(SYNTAX_GHOST);
// The ground is the look's (`surface/appearance/look.ts`); the static THEME above sets no
// background, so this theme's `&` and `.cm-gutters` are the code area's ground, and the fat
// cursor's text keeps its contrast on it.
export const lookTheme = (look: Look, scheme: Scheme): Extension[] => [
  EditorView.theme({
    "&": { backgroundColor: LOOK[look].ground },
    ".cm-gutters": { backgroundColor: LOOK[look].ground },
    ".cm-scroller": { lineHeight: `${LOOK[look].codeLineHeight}px` },
    ".cm-fat-cursor": { color: `${LOOK[look].ground} !important` },
  }),
  syntaxHighlighting(scheme === "ghost" ? GHOST : HIGHLIGHTS[look]),
];
