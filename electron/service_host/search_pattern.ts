// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The regular expression of a search, compiled from what was asked, and its matches in a text.
//
// `py_regex.ts` reads the pattern as Python's `re` does. What is refused here as `Unsupported`, and
// left to the daemon, is a text with a character the two engines read differently, and a match of
// nothing.

import { Unsupported } from "./daemon_forms";
import {
  BOUNDARY,
  DOTTED_DOTLESS,
  WORD_VERSIONS_DIFFER,
  isWordCharacter,
  literalPattern,
  translatePattern,
} from "./py_regex";
import type { SearchArgs } from "./search_arguments";

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

export interface Compiled {
  rx: RegExp;
  groups: number;
  avoid: RegExp | null;
  capturesQuantified: boolean;
  regex: boolean;
}

function wordWrapped(query: string, source: string): string {
  const chars = Array.from(query);
  const lead = isWordCharacter(chars[0]) ? BOUNDARY : "";
  const trail = isWordCharacter(chars[chars.length - 1]) ? BOUNDARY : "";
  return `${lead}(?:${source})${trail}`;
}

function textGuard(ignoreCase: boolean, mentionsI: boolean, usesWord: boolean): RegExp | null {
  const parts: string[] = [];
  if (ignoreCase && mentionsI) parts.push(DOTTED_DOTLESS.source.slice(1, -1));
  if (usesWord) parts.push(WORD_VERSIONS_DIFFER.source.slice(1, -1));
  return parts.length === 0 ? null : new RegExp(`[${parts.join("")}]`, "u");
}

export function compileQuery(
  args: Pick<SearchArgs, "q" | "regex" | "caseSensitive" | "word">,
): Compiled {
  if (LONE_SURROGATE.test(args.q)) throw new Unsupported("a query that holds a lone surrogate");
  const ignoreCase = !args.caseSensitive;
  const pattern = args.regex
    ? translatePattern(args.q, ignoreCase)
    : literalPattern(args.q, ignoreCase);
  const source = args.word ? wordWrapped(args.q, pattern.source) : pattern.source;
  const usesWord = pattern.usesWord || args.word;
  let rx: RegExp;
  try {
    rx = new RegExp(source, `gsu${ignoreCase ? "i" : ""}`);
  } catch {
    throw new Unsupported("a pattern V8 does not compile as the host wrote it");
  }
  return {
    rx,
    groups: pattern.groups,
    avoid: textGuard(ignoreCase, pattern.mentionsI, usesWord),
    capturesQuantified: pattern.capturesQuantified,
    regex: args.regex,
  };
}

export function spansOf(compiled: Compiled, text: string): Array<[number, number]> {
  if (compiled.avoid?.test(text))
    throw new Unsupported("a text that holds a character the two engines read differently");
  const out: Array<[number, number]> = [];
  const { rx } = compiled;
  rx.lastIndex = 0;
  for (let found = rx.exec(text); found !== null; found = rx.exec(text)) {
    if (found[0].length === 0) throw new Unsupported("an empty match");
    out.push([found.index, found.index + found[0].length]);
  }
  return out;
}
