// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The two looks (sprint 478, roadmap r16 E17; the Architect, 2026-11-11: the look before these
// changes kept "so we can judge these things against each other"). `original` holds every
// appearance value as it was drawn before sprint 477; `new` holds the values the appearance work
// sets. Each appearance change adds its value here, the original beside it, and its component reads
// the table for the look the viewer picked in Settings.

import { DEFAULT_TERMINAL_TYPE, terminalTypeVars, type TerminalType } from "./terminal_typography";

export type Look = "new" | "original";
export const LOOKS: readonly Look[] = ["new", "original"];

export interface LookValues {
  paneLineHeight: number;
  metaLineHeight: number;
  terminalLineHeight: number;
  codeLineHeight: number;
  ground: string;
  raised: string;
  replyColor: string;
  messageColor: string;
  syntax: Syntax;
}

export interface Syntax {
  comment: string;
  keyword: string;
  string: string;
  number: string;
  type: string;
  name: string;
  property: string;
  meta: string;
  punctuation: string;
}

const SYNTAX_475: Syntax = {
  comment: "#62676f",
  keyword: "#82a5c8",
  string: "#b7a4d8",
  number: "#cc8fb8",
  type: "#a9c0d8",
  name: "#e8eaee",
  property: "#b9bec5",
  meta: "#9c8fc4",
  punctuation: "#8a9099",
};
const SYNTAX_481: Syntax = {
  ...SYNTAX_475,
  keyword: "#7da3ca",
  type: "#b0bbd2",
  string: "#c7ade6",
  number: "#d496c3",
  meta: "#948dc5",
};

export function transcriptVars(
  v: LookValues,
  scheme: Scheme = "colour",
  terminalType: TerminalType = DEFAULT_TERMINAL_TYPE,
): Record<string, string> {
  const syntax = scheme === "ghost" ? SYNTAX_GHOST : v.syntax;
  const out: Record<string, string> = {
    "--transcript-reply": v.replyColor,
    "--transcript-message": v.messageColor,
  };
  for (const [k, c] of Object.entries(syntax)) out[`--syntax-${k}`] = c;
  return { ...out, ...terminalTypeVars(terminalType) };
}

export type Scheme = "colour" | "ghost";
export const SCHEMES: readonly Scheme[] = ["colour", "ghost"];
export const SYNTAX_GHOST: Syntax = {
  comment: "#62676f",
  keyword: "#93969a",
  string: "#aeb1b5",
  number: "#a0a3a7",
  type: "#bbbec3",
  name: "#e8eaee",
  property: "#c9ccd0",
  meta: "#86898d",
  punctuation: "#7a7c80",
};

export const LOOK: Record<Look, LookValues> = {
  original: {
    paneLineHeight: 2,
    metaLineHeight: 1.95,
    terminalLineHeight: 1.7,
    codeLineHeight: 23,
    ground: "#212327",
    raised: "#1a1c20",
    replyColor: "#b9bec5",
    messageColor: "#e2e5e9",
    syntax: SYNTAX_475,
  },
  new: {
    paneLineHeight: 1.54,
    metaLineHeight: 1.54,
    terminalLineHeight: 1.54,
    codeLineHeight: 20,
    ground: "#212327",
    raised: "#1a1c20",
    replyColor: "#b9bec5",
    messageColor: "#e2e5e9",
    syntax: SYNTAX_481,
  },
};
