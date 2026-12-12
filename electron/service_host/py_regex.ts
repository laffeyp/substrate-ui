// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/py_regex.ts
// Sprint 716 (connection refactor, stage 5): the daemon's search pattern,
// `daemon/workspace/search.py` `search_regex`, as JavaScript reads it.
//
// The daemon compiles a search query with Python's `re` (3.14.4, Unicode 16.0): the query itself
// when the search is a regular expression, its `re.escape` when it is not, `\b` at an end that is a
// word character when the search is whole word, `re.IGNORECASE` unless the search is case
// sensitive. The service host has V8's RegExp (Node 24.22.0, ICU 78.2, Unicode 17.0). The two read
// most patterns alike and a few differently, so this module answers for a pattern only when it can
// show the two read it alike, and refuses it (`Unsupported`: the window host asks the daemon, which
// answers with its own text) when it cannot. What is shown, and how (WORKING_AGREEMENT.md, "Node
// 24.22.0 and Python 3.14: search and replace (sprint 716)"):
//
//   - The pattern is read by a parser of the forms below; every other form is the daemon's.
//     Literals (any code point, an ASCII punctuation character escaped), `.`, `^`, `$`, `\d \D \w
//     \W \s \S \b \t \n \r \f \v`, classes of ASCII characters with ranges and `\d \w \s`, `(...)`,
//     `(?:...)`, `(?=...)`, `(?!...)`, `|`, and the quantifiers `* + ?` and `{n}`, `{n,}`, `{n,m}`
//     with a lazy `?`. Refused: a class with a non-ASCII member, a nested `[`, a leading `]` or an
//     odd `-`; `\D \W \S` inside a class; `\A \Z \B \x \u \0` and a back reference; every `(?` but
//     the three above (a named group, a flag, a look-behind, an atomic group, a comment); a
//     possessive quantifier or a second one; `{,n}`; a quantifier after an assertion; a quantifier
//     on a group that can match nothing.
//   - A pattern that can match the empty string is the daemon's. `finditer` and `exec` read a match
//     that is empty differently (Python 3.7 tries a longer match at the same place, JavaScript
//     moves on one); a pattern that cannot match nothing has no empty match and the two walk a line
//     alike.
//   - `.` is any character in a line (a line has no `\n`, the one character Python's `.` stops at)
//     and `$` is the end of it; `s` is set so JavaScript's `.` does not stop at `\r`, U+2028 or
//     U+2029, which Python's does not.
//   - `\w` is `[\p{L}\p{N}_]`, `\d` is `\p{Nd}`, `\s` is the 29 characters `str.isspace` holds:
//     each equal to Python's over every code point except 4,658 that Unicode 17 assigns and Unicode
//     16 does not (`WORD_VERSIONS_DIFFER`); a line or path that holds one of them, in a search that
//     reads `\w`, `\d` or `\b`, is the daemon's.
//   - Case folding under `i` (JavaScript's `iu` and Python's `re.IGNORECASE`) is equal over every
//     pair of the 3,057 code points that have any case, except four: `I`, `i`, U+0130 and U+0131
//     (Python folds `i` and `I` to U+0130 and U+0131 too). A pattern that names U+0130 or U+0131 is
//     the daemon's; one that names `i` or `I` (in a literal, a class member or a range) is answered
//     unless a line holds U+0130 or U+0131.
//   - A capture group under a quantifier keeps its last iteration's text in Python and loses it
//     when an iteration starts in JavaScript, so `capturesQuantified` is told to the replace, which
//     then refuses a replacement that reads `$n`.
// harness/file_service_parity.ts `caseSearchPatterns` runs the daemon's own `search_regex` and this
// module over a generated set of patterns and lines and compares every match.

import { Unsupported } from "./daemon_forms";

/** A node of the pattern read so far: its JavaScript source, whether it can match nothing, and
 * whether a quantifier may follow it. */
interface Node {
  src: string;
  nullable: boolean;
  quantifiable: boolean;
}

/** The result of reading a pattern. */
export interface Pattern {
  source: string;
  groups: number;
  /** The pattern names `i` or `I` (a literal, a class member or a range that holds one). */
  mentionsI: boolean;
  /** The pattern reads Python's `\w`, `\d` or `\b`. */
  usesWord: boolean;
  capturesQuantified: boolean;
}

/** The code points Unicode 17 (Node 24.22.0, ICU 78.2) assigns as a letter or a number and Unicode
 *  16 (Python 3.14.4) does not, plus U+0345, which `iu` folds to a letter: the characters on which
 *  `\w`, `\d` and `\b` differ (measured over every code point, 2026-12-05). */
export const WORD_VERSIONS_DIFFER =
  /[\u{345}\u{88F}\u{C5C}\u{CDC}\u{A7CE}-\u{A7CF}\u{A7D2}\u{A7D4}\u{A7F1}\u{10940}-\u{10959}\u{10EC5}-\u{10EC7}\u{11DB0}-\u{11DDB}\u{11DE0}-\u{11DE9}\u{16EA0}-\u{16EB8}\u{16EBB}-\u{16ED3}\u{16FF2}-\u{16FF6}\u{187F8}-\u{187FF}\u{18D09}-\u{18D1E}\u{18D80}-\u{18DF2}\u{1E6C0}-\u{1E6DE}\u{1E6E0}-\u{1E6E2}\u{1E6E4}-\u{1E6E5}\u{1E6E7}-\u{1E6ED}\u{1E6F0}-\u{1E6F4}\u{1E6FE}-\u{1E6FF}\u{2B73A}-\u{2B73F}\u{2CEA2}-\u{2CEAD}\u{323B0}-\u{33479}]/u;
/** The two characters Python's `re.IGNORECASE` folds with `i` and `I` and `iu` does not. */
export const DOTTED_DOTLESS = /[İı]/u;

const WORD = "[\\p{L}\\p{N}_]";
const NOT_WORD = "[^\\p{L}\\p{N}_]";
/** `str.isspace`'s 29 code points, as the body of a class. */
const SPACE_BODY =
  "\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
/** Python's `\b`: a place between a word character and anything else, the ends counting as anything
 * else. */
export const BOUNDARY = `(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`;

const SYNTAX = /[\\^$.*+?()[\]{}|/]/;
/** A character as a JavaScript pattern takes it literally. */
export const literal = (char: string): string => (SYNTAX.test(char) ? `\\${char}` : char);

/** `re.match(r"\w", char)` for one character, or a refusal for one on which the two versions of
 * Unicode differ. */
export function isWordCharacter(char: string): boolean {
  if (WORD_VERSIONS_DIFFER.test(char))
    throw new Unsupported("a character whose word class the two Unicode versions give differently");
  return new RegExp(`^${WORD}$`, "u").test(char);
}

const MAX_REPEAT = 1000;
const ASCII_PUNCTUATION = /^[\x20-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]$/;
const CONTROLS: Record<string, string> = { t: "\\t", n: "\\n", r: "\\r", f: "\\f", v: "\\v" };
const CONTROL_CODES: Record<string, number> = { t: 9, n: 10, r: 13, f: 12, v: 11 };

/** A quantifier as read: its source and its smallest count. */
interface Quantifier {
  src: string;
  min: number;
}

/** `{m}`, `{m,}` or `{m,n}` at `at`, as Python reads a `{`: the text it spans and its parts, or
 * null for a `{` that is a literal. */
function bracesAt(
  chars: readonly string[],
  at: number,
): { length: number; lo: string; comma: boolean; hi: string } | null {
  const found = /^\{(\d*)(?:(,)(\d*))?\}/.exec(chars.slice(at, at + 24).join(""));
  if (found === null || chars[at + 1] === "}") return null;
  return { length: found[0].length, lo: found[1], comma: found[2] === ",", hi: found[3] ?? "" };
}

class Parser {
  private at = 0;
  groups = 0;
  mentionsI = false;
  usesWord = false;
  capturesQuantified = false;

  constructor(
    private readonly chars: readonly string[],
    private readonly ignoreCase: boolean,
  ) {}

  private peek(offset = 0): string | undefined {
    return this.chars[this.at + offset];
  }

  parse(): Node {
    const node = this.alternation();
    if (this.at < this.chars.length) throw new Unsupported("an unbalanced parenthesis");
    return node;
  }

  private alternation(): Node {
    const branches = [this.sequence()];
    while (this.peek() === "|") {
      this.at += 1;
      branches.push(this.sequence());
    }
    return {
      src: branches.map((branch) => branch.src).join("|"),
      nullable: branches.some((branch) => branch.nullable),
      quantifiable: true,
    };
  }

  private sequence(): Node {
    const items: Node[] = [];
    for (
      let next = this.peek();
      next !== undefined && next !== "|" && next !== ")";
      next = this.peek()
    )
      items.push(this.item());
    return {
      src: items.map((item) => item.src).join(""),
      nullable: items.every((item) => item.nullable),
      quantifiable: true,
    };
  }

  private item(): Node {
    const before = this.groups;
    const atom = this.atom();
    const quantifier = this.quantifier();
    if (quantifier === null) return atom;
    if (!atom.quantifiable) throw new Unsupported("a quantifier after an assertion");
    if (atom.nullable) throw new Unsupported("a quantified group that can match nothing");
    if (this.groups > before) this.capturesQuantified = true;
    return { src: atom.src + quantifier.src, nullable: quantifier.min === 0, quantifiable: false };
  }

  private quantifier(): Quantifier | null {
    const found = this.firstQuantifier();
    if (found === null) return null;
    if (this.peek() === "?") {
      this.at += 1;
      found.src += "?";
    }
    const after = this.peek();
    if (
      after === "*" ||
      after === "+" ||
      after === "?" ||
      (after === "{" && bracesAt(this.chars, this.at) !== null)
    )
      throw new Unsupported("a second quantifier");
    return found;
  }

  /** `*`, `+`, `?` or a brace form at the cursor, consumed; null (nothing consumed) when there is
   * none. */
  private firstQuantifier(): Quantifier | null {
    const next = this.peek();
    if (next === "*" || next === "?") {
      this.at += 1;
      return { src: next, min: 0 };
    }
    if (next === "+") {
      this.at += 1;
      return { src: "+", min: 1 };
    }
    return next === "{" ? this.braces() : null;
  }

  /** `{m}`, `{m,}`, `{m,n}`; null (nothing consumed) for a `{` that is a literal. */
  private braces(): Quantifier | null {
    const found = bracesAt(this.chars, this.at);
    if (found === null) return null;
    if (found.lo === "") throw new Unsupported("a quantifier with no lower bound");
    const min = Number(found.lo);
    const max = found.comma ? (found.hi === "" ? Infinity : Number(found.hi)) : min;
    if (max < min || min > MAX_REPEAT || (Number.isFinite(max) && max > MAX_REPEAT))
      throw new Unsupported("a repeat count the host does not read");
    this.at += found.length;
    const src = found.comma ? `{${found.lo},${found.hi}}` : `{${found.lo}}`;
    return { src, min };
  }

  private atom(): Node {
    const next = this.peek() as string;
    this.at += 1;
    switch (next) {
      case "(":
        return this.group();
      case "[":
        return this.charClass();
      case "\\":
        return this.escape();
      case "{":
        return this.openBrace();
      case "*":
      case "+":
      case "?":
        throw new Unsupported("a quantifier with nothing before it");
      default:
        return this.simple(next);
    }
  }

  /** The atoms that read no further: `.`, an anchor, a `}` or `]` that stands for itself, any other
   * character. */
  private simple(next: string): Node {
    if (next === ".") return { src: ".", nullable: false, quantifiable: true };
    if (next === "^" || next === "$") return { src: next, nullable: true, quantifiable: false };
    if (next === "}" || next === "]")
      return { src: `\\${next}`, nullable: false, quantifiable: true };
    return this.character(next);
  }

  private openBrace(): Node {
    this.at -= 1;
    if (bracesAt(this.chars, this.at) !== null)
      throw new Unsupported("a quantifier with nothing before it");
    this.at += 1;
    return { src: "\\{", nullable: false, quantifiable: true };
  }

  /** A character that stands for itself. Under `i`, the two Python folds and JavaScript does not
   * are the daemon's; `i` and `I` are told. */
  private character(char: string): Node {
    if (this.ignoreCase && (char === "İ" || char === "ı"))
      throw new Unsupported("a character Python folds with `i` and JavaScript does not");
    if (char === "i" || char === "I") this.mentionsI = true;
    return { src: literal(char), nullable: false, quantifiable: true };
  }

  private group(): Node {
    let head = "(";
    let assertion = false;
    if (this.peek() === "?") {
      const kind = this.peek(1);
      this.at += 2;
      if (kind === ":") head = "(?:";
      else if (kind === "=" || kind === "!") {
        head = `(?${kind}`;
        assertion = true;
      } else throw new Unsupported("a group form the host does not read");
    } else this.groups += 1;
    const inner = this.alternation();
    if (this.peek() !== ")") throw new Unsupported("an unterminated group");
    this.at += 1;
    return {
      src: `${head}${inner.src})`,
      nullable: assertion || inner.nullable,
      quantifiable: !assertion,
    };
  }

  private escape(): Node {
    const next = this.peek();
    if (next === undefined) throw new Unsupported("a pattern that ends in a backslash");
    this.at += 1;
    if (next === "b") {
      this.usesWord = true;
      return { src: BOUNDARY, nullable: true, quantifiable: false };
    }
    const named = this.classEscape(next);
    if (named !== null) return { src: named, nullable: false, quantifiable: true };
    if (CONTROLS[next] !== undefined)
      return { src: CONTROLS[next], nullable: false, quantifiable: true };
    if (ASCII_PUNCTUATION.test(next))
      return { src: literal(next), nullable: false, quantifiable: true };
    throw new Unsupported("an escape the host does not read");
  }

  /** `\d \D \w \W \s \S` outside a class. */
  private classEscape(letter: string): string | null {
    if (letter === "d") {
      this.usesWord = true;
      return "\\p{Nd}";
    }
    if (letter === "D") {
      this.usesWord = true;
      return "\\P{Nd}";
    }
    if (letter === "w") {
      this.usesWord = true;
      return WORD;
    }
    if (letter === "W") {
      this.usesWord = true;
      return NOT_WORD;
    }
    if (letter === "s") return `[${SPACE_BODY}]`;
    if (letter === "S") return `[^${SPACE_BODY}]`;
    return null;
  }

  // ── a class
  // ───────────────────────────────────────────────────────────────────────────────────────

  private charClass(): Node {
    const negated = this.peek() === "^";
    if (negated) this.at += 1;
    const members: string[] = [];
    for (;;) {
      const next = this.peek();
      if (next === undefined) throw new Unsupported("an unterminated class");
      if (next === "]" && members.length > 0) break;
      this.at += 1;
      members.push(this.member(next, members.length === 0));
    }
    this.at += 1;
    return {
      src: `[${negated ? "^" : ""}${members.join("")}]`,
      nullable: false,
      quantifiable: true,
    };
  }

  /** One member of a class, or a range, as the body of a JavaScript class: `char` is its first
   * character, `atStart` true for the class's first member. */
  private member(char: string, atStart: boolean): string {
    if (char === "]" || char === "[") throw new Unsupported("a class form the host does not read");
    if (char === "\\") return this.classBackslash();
    if (char === "-") return this.dash(atStart);
    return this.range(this.asciiCode(char));
  }

  private asciiCode(char: string): number {
    const code = char.codePointAt(0) as number;
    if (code > 0x7f) throw new Unsupported("a class member that is not ASCII");
    return code;
  }

  /** A `-` read as a member: only the first or the last stands for itself. */
  private dash(atStart: boolean): string {
    if (!atStart && this.peek() !== "]")
      throw new Unsupported("a dash in a class the host does not read");
    return "\\x2d";
  }

  private classBackslash(): string {
    const next = this.peek();
    if (next === undefined) throw new Unsupported("a pattern that ends in a backslash");
    this.at += 1;
    if (next === "d") {
      this.usesWord = true;
      return this.afterClassEscape("\\p{Nd}");
    }
    if (next === "w") {
      this.usesWord = true;
      return this.afterClassEscape("\\p{L}\\p{N}_");
    }
    if (next === "s") return this.afterClassEscape(SPACE_BODY);
    if (CONTROL_CODES[next] !== undefined) return this.range(CONTROL_CODES[next]);
    if (next.length === 1 && ASCII_PUNCTUATION.test(next)) return this.range(next.charCodeAt(0));
    throw new Unsupported("a class escape the host does not read");
  }

  private afterClassEscape(body: string): string {
    if (this.peek() === "-" && this.peek(1) !== "]")
      throw new Unsupported("a range from a class escape");
    return body;
  }

  /** The member whose first character is `lo`: itself, or the range `lo-hi`. Under `i`, a member or
   * a range that holds `i` or `I` is told. */
  private range(lo: number): string {
    let hi = lo;
    if (this.peek() === "-" && this.peek(1) !== "]" && this.peek(1) !== undefined) {
      this.at += 1;
      hi = this.rangeEnd();
      if (hi < lo) throw new Unsupported("a range out of order");
    }
    if ((lo <= 0x49 && 0x49 <= hi) || (lo <= 0x69 && 0x69 <= hi)) this.mentionsI = true;
    return lo === hi ? hex(lo) : `${hex(lo)}-${hex(hi)}`;
  }

  /** The upper end of a range: one ASCII character, or an escape of one. */
  private rangeEnd(): number {
    const next = this.peek() as string;
    this.at += 1;
    if (next !== "\\") {
      if (next === "[" || next === "]") throw new Unsupported("a range end the host does not read");
      return this.asciiCode(next);
    }
    const escaped = this.peek();
    if (escaped === undefined) throw new Unsupported("a pattern that ends in a backslash");
    this.at += 1;
    if (CONTROL_CODES[escaped] !== undefined) return CONTROL_CODES[escaped];
    if (ASCII_PUNCTUATION.test(escaped)) return escaped.charCodeAt(0);
    throw new Unsupported("a range end the host does not read");
  }
}

const hex = (code: number): string => `\\x${code.toString(16).padStart(2, "0")}`;

/** A Python pattern as a JavaScript pattern for the flags `gsu` (and `i`), or `Unsupported`. */
export function translatePattern(pattern: string, ignoreCase: boolean): Pattern {
  const parser = new Parser(Array.from(pattern), ignoreCase);
  const node = parser.parse();
  if (node.nullable) throw new Unsupported("a pattern that can match nothing");
  return {
    source: node.src,
    groups: parser.groups,
    mentionsI: parser.mentionsI,
    usesWord: parser.usesWord,
    capturesQuantified: parser.capturesQuantified,
  };
}

/** `re.escape(query)` as a JavaScript pattern: every character itself. Under `i`, U+0130 and U+0131
 * are the daemon's and `i` and `I` are told. */
export function literalPattern(query: string, ignoreCase: boolean): Pattern {
  const chars = Array.from(query);
  if (ignoreCase && chars.some((char) => char === "İ" || char === "ı"))
    throw new Unsupported("a character Python folds with `i` and JavaScript does not");
  return {
    source: chars.map(literal).join(""),
    groups: 0,
    mentionsI: chars.some((char) => char === "i" || char === "I"),
    usesWord: false,
    capturesQuantified: false,
  };
}
