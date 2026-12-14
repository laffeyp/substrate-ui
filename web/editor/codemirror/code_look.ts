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
} from "../../surface/appearance/look";

export const ACCENT = "#82a5c8";
export const ADDED = "#7fb3b8";
const REMOVED = "#c26058";

export function languageOf(path: string): LanguageDescription | null {
  return LanguageDescription.matchFilename(languages, path.slice(path.lastIndexOf("/") + 1));
}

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
    ".cm-change-gutter .cm-gutterElement": { width: "14px", textAlign: "center" },
    ".cm-removed": { color: REMOVED, paddingLeft: "6px", whiteSpace: "pre", userSelect: "none" },
    "&.cm-focused": { outline: "none" },
    ".cm-find-match": { backgroundColor: "rgba(130,165,200,.22)", borderRadius: "2px" },
    ".cm-selectionMatch": { backgroundColor: "rgba(130,165,200,.14)", borderRadius: "2px" },
    ".cm-find-scope": { backgroundColor: "rgba(130,165,200,.07)" },
    ".cm-find-current": { backgroundColor: "rgba(130,165,200,.5)" },
    ".cm-follow": {
      boxShadow: `inset 2px 0 0 ${ACCENT}`,
      backgroundColor: "rgba(130,165,200,.08)",
    },
    ".cm-fat-cursor": { background: `${ACCENT} !important` },
    "&:not(.cm-focused) .cm-fat-cursor": {
      background: "none !important",
      outline: `solid 1px ${ACCENT} !important`,
      color: "transparent !important",
    },
  },
  { dark: true },
);

export const READ_ONLY: Extension[] = [EditorState.readOnly.of(true)];
export const BYTE_TEXT: Extension[] = [EditorState.lineSeparator.of("\n"), highlightSpecialChars()];

export const CONF = {
  binding: new Compartment(),
  language: new Compartment(),
  look: new Compartment(),
  matches: new Compartment(),
};
const PROSE = new Set(["Markdown"]);
export const matchesFor = (on: boolean, lang: string | null) =>
  on && lang && !PROSE.has(lang) ? highlightSelectionMatches() : [];
const HIGHLIGHTS: Record<Look, ReturnType<typeof highlightFor>> = {
  new: highlightFor(LOOK.new.syntax),
  original: highlightFor(LOOK.original.syntax),
};
const GHOST = highlightFor(SYNTAX_GHOST);
export const lookTheme = (look: Look, scheme: Scheme): Extension[] => [
  EditorView.theme({
    "&": { backgroundColor: LOOK[look].ground },
    ".cm-gutters": { backgroundColor: LOOK[look].ground },
    ".cm-scroller": { lineHeight: `${LOOK[look].codeLineHeight}px` },
    ".cm-fat-cursor": { color: `${LOOK[look].ground} !important` },
  }),
  syntaxHighlighting(scheme === "ghost" ? GHOST : HIGHLIGHTS[look]),
];
