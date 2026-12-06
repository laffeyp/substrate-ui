// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/search.ts
// Sprint 716 (connection refactor, stage 5): the file service's search group, the two routes that read text.
//
//   GET  /api/session/<id>/search?q=&regex=1&case=1&word=1&include=&exclude=   `server.py` `_session_search` over `_workspace_search`: the matching lines
//        of the workspace's files, and the files and folders whose path matches, ranges in UTF-16 units.
//   POST /api/session/<id>/search                                              the same with a JSON body `{q, regex, case, word, include, exclude, buffers}`:
//        `buffers`, the editor's unsaved text by path, is searched in place of the file on disk.
//   POST /api/session/<id>/search/replace                                      `_session_search_replace` over `_workspace_replace`: the new text of each
//        file a replace changes, the hash each was read at; nothing is written. Body `{q, regex, case, word, include, exclude, replace, path?, line?,
//        index?, buffers}`.
//
// The daemon refuses a body over 4 MiB with a 413 before it reads any of it (`_MAX_BODY_BYTES`). The window host sends a body over its port to this
// host as a string, and no cap applies on that path (WORKING_AGREEMENT.md, "search and replace (sprint 716)"): a search with a 7 MB unsaved buffer
// is answered here (BLACKBOARD 2026-12-05, the settled question on the search body).
//
// The walk is `listing.ts`'s with the search's include and exclude globs. The pattern is `py_regex.ts`: Python's `re` as the daemon reads it, or a
// refusal. As in the groups before it, the host answers only what it answers as the daemon does and the rest is the daemon's: a refusal (a query
// that does not compile, a path outside the workspace, a body that is not JSON) keeps the daemon's text and its `API_REFUSED`, and so does a
// request the host cannot show it reads as Python does (`Unsupported`: a pattern form, a body form, a character on which the two Unicode versions
// differ, a replacement that reads a group Python and JavaScript hold differently). What the host reads of a JSON body is the daemon's
// `_read_json_body` and `_buffers`, and `msgspec`: a body with a `\\ud800`-form escape, a number the host does not read as msgspec does, a
// non-string `q`, an unknown type for a flag are the daemon's.
//
// The trace: FILES_SEARCHED and FILES_REPLACE_PREPARED with the daemon's payloads. The host reports each to main, which writes them (files.ts).
//
// Sprint 718 (a search cannot stall the service host): the host's event loop serves every window's watch, read, listing and diff, and one match
// of a pattern with catastrophic backtracking (`(a+)+$` over a run of `a`) never returns, so the per-slice pacer below cannot interrupt it. The
// search and the replace therefore run in a `worker_threads` Worker (`SearchWorkers`, the last section; entry `search_worker.ts`), and the loop only
// posts the job and waits. A cancel, or the request's deadline (the window host posts a cancel when it passes), calls `worker.terminate()`, which
// stops the match mid-regex (measured on Node 24.22.0: 0.7 ms) and ends the thread. Everything above that section is unchanged and still runs on
// whichever thread calls it: the Worker runs `runSearchJob`, which parses the request, so a body of any size is never parsed on the loop either.

import { createHash } from "node:crypto";
import { isUtf8 } from "node:buffer";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import { Worker } from "node:worker_threads";
import { FilesReplacePreparedScope, Signal, type SignalPayloads } from "../signals.gen";
import { Unsupported, byCodePoint, jsonText, resolveWithin } from "./daemon_forms";
import { searchGlobs, walkFiles, type Walked } from "./listing";
import { BOUNDARY, DOTTED_DOTLESS, WORD_VERSIONS_DIFFER, isWordCharacter, literalPattern, translatePattern } from "./py_regex";

/** What a search or a replace that succeeded reports to the trace, as the daemon wrote it. */
export type SearchReport =
  | { name: Signal.FILES_SEARCHED; payload: SignalPayloads[Signal.FILES_SEARCHED] }
  | { name: Signal.FILES_REPLACE_PREPARED; payload: SignalPayloads[Signal.FILES_REPLACE_PREPARED] };

/** A search or a replace that succeeded: the daemon's body, and the tag the daemon wrote with it. */
export interface SearchSuccess { body: string; report: SearchReport }

/** `server.py` WORKSPACE_SEARCH_MAX_LINES, WORKSPACE_SEARCH_MAX_TEXT and WORKSPACE_SEARCH_MAX_NAMES. */
const MAX_LINES = 2000;
const MAX_TEXT = 1000;
const MAX_NAMES = 500;
/** How long the host works at one stretch of a search before it lets other work (a watch, a read) run. */
const SLICE_MS = 20;

// ── the request ───────────────────────────────────────────────────────────────────────────────────

/** What a search is asked: the daemon's `q`, flags and globs, and the editor's unsaved text. */
export interface SearchArgs {
  q: string;
  regex: boolean;
  caseSensitive: boolean;
  word: boolean;
  include: string;
  exclude: string;
  buffers: ReadonlyMap<string, string>;
}

/** What a replace is asked, besides what a search is: the daemon's `replace`, `path`, `line` and `index`, and the scope its trace names. */
export interface ReplaceArgs extends SearchArgs {
  replacement: string;
  path: string | null;
  line: number | null;
  index: number | null;
  scope: FilesReplacePreparedScope;
}

/** A number as the JSON reader of the body saw it written. */
interface Lexeme { holder: unknown; key: string; source: string }

const ESCAPED_SURROGATE = /\\u[dD][89a-fA-F]/;
const NUMBER_LEXEME = /^-?\d{1,15}(?:\.\d{1,15})?(?:[eE][+-]?\d{1,2})?$/;
const INTEGER_LEXEME = /^(?:0|-?[1-9]\d{0,14})$/;

/** The daemon's `_read_json_body` for a body the host reads: nothing is `{}`, a JSON object is itself, any other JSON is `{}`, and what msgspec or
 *  the host may read differently is `Unsupported`. The numbers are returned with the text each was written as (`line` and `index` are read as
 *  Python's `isinstance(x, int)` reads them: a whole number written with no fraction or exponent). */
function readBody(text: string): { body: Record<string, unknown>; lexemes: Lexeme[] } {
  if (text === "") return { body: {}, lexemes: [] };
  if (ESCAPED_SURROGATE.test(text)) throw new Unsupported("a body with a surrogate escape");
  const lexemes: Lexeme[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text, function reviver(this: unknown, key: string, value: unknown, context?: { source?: string }) {
      if (typeof value === "number") lexemes.push({ holder: this, key, source: context?.source ?? "" });
      return value;
    });
  } catch { throw new Unsupported("a body that is not JSON"); }
  if (lexemes.some((lexeme) => !NUMBER_LEXEME.test(lexeme.source))) throw new Unsupported("a number the host does not read as msgspec does");
  const body = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  return { body, lexemes };
}

/** `_buffers`: the editor's unsaved text by workspace path, strings only. */
function buffersOf(body: Record<string, unknown>): Map<string, string> {
  const raw = body.buffers;
  const out = new Map<string, string>();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) if (typeof value === "string") out.set(key, value);
  return out;
}

/** The text the search handler's `args` dictionary holds for a body's value: `True` is `"1"`, `False` is `"0"`, a string is itself. */
function argText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "1" : "0";
  throw new Unsupported("a search field of a type the host does not read");
}

/** GET `/search?...`: the first non-blank value of each name, as `parse_qs(...)[name][0]` has it, and `1` for a flag that is on. */
export function searchArgsFromQuery(query: ReadonlyMap<string, string>): SearchArgs {
  const flag = (name: string): boolean => query.get(name) === "1";
  return { q: query.get("q") ?? "", regex: flag("regex"), caseSensitive: flag("case"), word: flag("word"), include: query.get("include") ?? "", exclude: query.get("exclude") ?? "", buffers: new Map() };
}

/** POST `/search` with a JSON body: only the six keys the handler reads, each as text. */
export function searchArgsFromBody(text: string): SearchArgs {
  const { body } = readBody(text);
  const field = (name: string): string => (name in body ? argText(body[name]) : "");
  return { q: field("q"), regex: field("regex") === "1", caseSensitive: field("case") === "1", word: field("word") === "1", include: field("include"), exclude: field("exclude"), buffers: buffersOf(body) };
}

/** `str(value or "")` of a body's text field: itself when it is a string, nothing when it is falsy, and a refusal for any other value (Python's `str`). */
function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined || value === null || value === false || value === 0 || (Array.isArray(value) && value.length === 0)) return "";
  throw new Unsupported("a replace field of a type the host does not read");
}

/** `line if isinstance(line, int) else None`: a whole number written as one; a boolean is an `int` in Python and a refusal here. */
function wholeOrNone(body: Record<string, unknown>, lexemes: readonly Lexeme[], name: string): number | null {
  const value = body[name];
  if (typeof value === "boolean") throw new Unsupported("a boolean where Python reads an int");
  if (typeof value !== "number") return null;
  const lexeme = lexemes.find((entry) => entry.holder === body && entry.key === name);
  return lexeme !== undefined && INTEGER_LEXEME.test(lexeme.source) ? value : null;
}

/** POST `/search/replace`: `_session_search_replace`'s reading of its body. */
export function replaceArgsFromBody(text: string): ReplaceArgs {
  const { body, lexemes } = readBody(text);
  const path = textOf(body.path);
  const index = body.index;
  return {
    q: textOf(body.q), regex: body.regex === true, caseSensitive: body.case === true, word: body.word === true,
    include: textOf(body.include), exclude: textOf(body.exclude), buffers: buffersOf(body), replacement: textOf(body.replace),
    path: path === "" ? null : path, line: wholeOrNone(body, lexemes, "line"), index: wholeOrNone(body, lexemes, "index"),
    scope: index !== undefined && index !== null ? FilesReplacePreparedScope.ONE : path !== "" ? FilesReplacePreparedScope.FILE : FilesReplacePreparedScope.ALL,
  };
}

// ── the pattern ───────────────────────────────────────────────────────────────────────────────────

/** A UTF-16 unit of a surrogate pair that has no other half (`String.prototype.isWellFormed` is false). */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** What a query compiles to: the expression for `exec`, how many groups it holds, and the text it may not be run over. */
export interface Compiled { rx: RegExp; groups: number; avoid: RegExp | null; capturesQuantified: boolean; regex: boolean }

/** `("\\b" if re.match(r"\w", query[:1]) else "") + f"(?:{src})" + ("\\b" if re.match(r"\w", query[-1:]) else "")`. */
function wordWrapped(query: string, source: string): string {
  const chars = Array.from(query);
  const lead = isWordCharacter(chars[0]) ? BOUNDARY : "";
  const trail = isWordCharacter(chars[chars.length - 1]) ? BOUNDARY : "";
  return `${lead}(?:${source})${trail}`;
}

/** The text a pattern may not be run over: what the two engines read differently, which only a character in the text can tell (see `py_regex.ts`). */
function textGuard(ignoreCase: boolean, mentionsI: boolean, usesWord: boolean): RegExp | null {
  const parts: string[] = [];
  if (ignoreCase && mentionsI) parts.push(DOTTED_DOTLESS.source.slice(1, -1));
  if (usesWord) parts.push(WORD_VERSIONS_DIFFER.source.slice(1, -1));
  return parts.length === 0 ? null : new RegExp(`[${parts.join("")}]`, "u");
}

/** `_search_regex`: the query as Python's `re` reads it, as the same pattern for V8, or `Unsupported`. */
export function compileQuery(args: Pick<SearchArgs, "q" | "regex" | "caseSensitive" | "word">): Compiled {
  if (LONE_SURROGATE.test(args.q)) throw new Unsupported("a query that holds a lone surrogate");
  const ignoreCase = !args.caseSensitive;
  const pattern = args.regex ? translatePattern(args.q, ignoreCase) : literalPattern(args.q, ignoreCase);
  const source = args.word ? wordWrapped(args.q, pattern.source) : pattern.source;
  const usesWord = pattern.usesWord || args.word;
  let rx: RegExp;
  try { rx = new RegExp(source, `gsu${ignoreCase ? "i" : ""}`); } catch { throw new Unsupported("a pattern V8 does not compile as the host wrote it"); }
  return { rx, groups: pattern.groups, avoid: textGuard(ignoreCase, pattern.mentionsI, usesWord), capturesQuantified: pattern.capturesQuantified, regex: args.regex };
}

/** `rx.finditer(text)` without the empty matches, as `[start, end)` in UTF-16 units. A pattern the parser let in cannot match nothing; one that
 *  does (a fault of the parser) is the daemon's. */
export function spansOf(compiled: Compiled, text: string): Array<[number, number]> {
  if (compiled.avoid?.test(text)) throw new Unsupported("a text that holds a character the two engines read differently");
  const out: Array<[number, number]> = [];
  const { rx } = compiled;
  rx.lastIndex = 0;
  for (let found = rx.exec(text); found !== null; found = rx.exec(text)) {
    if (found[0].length === 0) throw new Unsupported("an empty match");
    out.push([found.index, found.index + found[0].length]);
  }
  return out;
}

// ── lines and files ───────────────────────────────────────────────────────────────────────────────

/** `_lines`: each line's text and its end (`\r\n`, `\n`, or "" for the last), the last line keeping a `\r` it ends with. */
export function pyLines(text: string): Array<[string, string]> {
  const out = text.split("\n").map((part): [string, string] => (part.endsWith("\r") ? [part.slice(0, -1), "\r\n"] : [part, "\n"]));
  const last = out[out.length - 1];
  out[out.length - 1] = [last[0] + (last[1] === "\r\n" ? "\r" : ""), ""];
  return out;
}

/** What `_read_text` reads: a file's text and its bytes, or null for a file that cannot be read, holds a NUL byte or is not UTF-8. */
async function readText(target: string): Promise<{ text: string; data: Buffer } | null> {
  const data = await readFile(target).catch(() => null);
  if (data === null || data.includes(0) || !isUtf8(data)) return null;
  return { text: data.toString("utf8"), data };
}

/** pathlib's `base / rel`: empty and `.` parts are dropped and nothing else is changed (`..` and links are the filesystem's). */
function under(base: string, rel: string): string {
  const parts = rel.split("/").filter((part) => part !== "" && part !== ".");
  return parts.length === 0 ? base : `${base === "/" ? "" : base}/${parts.join("/")}`;
}

/** Lets other work run when this one has held the thread for a slice, and ends it when the read was cancelled. */
class Pacer {
  private since = performance.now();
  constructor(private readonly signal: AbortSignal) {}

  async tick(): Promise<void> {
    if (this.signal.aborted) throw new Unsupported("the read was cancelled");
    if (performance.now() - this.since < SLICE_MS) return;
    await new Promise<void>((resolve) => { setImmediate(resolve); });
    this.since = performance.now();
    if (this.signal.aborted) throw new Unsupported("the read was cancelled");
  }
}

// ── search ────────────────────────────────────────────────────────────────────────────────────────

interface Hit { line: number; text: string; ranges: Array<[number, number]> }
interface FileHits { path: string; lines: Hit[] }

/** What the walk of the files has counted so far: lines kept, matches, and whether a cut was met. */
interface Tally { lines: number; matches: number; truncated: boolean; buffers: number }

/** The first `MAX_TEXT` code points of a line and the UTF-16 length they take (`text = line[:1000]`, `cap = _u16(line, len(text))`). */
function cutText(line: string): { text: string; cap: number } {
  if (line.length <= MAX_TEXT) return { text: line, cap: line.length };
  let at = 0;
  for (let kept = 0; kept < MAX_TEXT && at < line.length; kept += 1) at += (line.codePointAt(at) as number) > 0xffff ? 2 : 1;
  return { text: line.slice(0, at), cap: at };
}

/** One file's matching lines, until the cap: a line with a match past `MAX_LINES` marks the result cut and ends the file. */
function hitsOf(text: string, compiled: Compiled, tally: Tally, into: Hit[]): void {
  let number = 0;
  for (const [line] of pyLines(text)) {
    number += 1;
    const ranges = spansOf(compiled, line);
    if (ranges.length === 0) continue;
    if (tally.lines === MAX_LINES) { tally.truncated = true; return; }
    const { text: kept, cap } = cutText(line);
    into.push({ line: number, text: kept, ranges: ranges.filter(([start]) => start < cap) });
    tally.lines += 1;
    tally.matches += ranges.length;
  }
}

/** The text of one walked file: the editor's buffer for it, or the file on disk (null when `_read_text` is). */
async function textFor(base: string, rel: string, buffers: ReadonlyMap<string, string>, tally: Tally): Promise<string | null> {
  const buffer = buffers.get(rel);
  if (buffer !== undefined) { tally.buffers += 1; return buffer; }
  return (await readText(under(base, rel)))?.text ?? null;
}

const countPoints = (text: string): number => Array.from(text).length;

/** `_name_matches`: the walked files and their folders whose path the pattern matches, the match in the name ranking above one only in the folders,
 *  a shorter path above a longer one, then the path's order; at most `MAX_NAMES`. */
function nameMatches(paths: readonly string[], compiled: Compiled): Array<{ path: string; kind: string; ranges: Array<[number, number]> }> {
  const dirs = new Set<string>();
  for (const path of paths) {
    const parts = path.split("/");
    for (let n = 1; n < parts.length; n += 1) dirs.add(parts.slice(0, n).join("/"));
  }
  const found: Array<{ rank: number; length: number; path: string; kind: string; ranges: Array<[number, number]> }> = [];
  const consider = (path: string, kind: string): void => {
    if (compiled.regex && path.includes("\n")) throw new Unsupported("a path with a line feed, which Python's `.` and `$` read differently");
    const spans = spansOf(compiled, path);
    if (spans.length === 0) return;
    const at = path.lastIndexOf("/") + 1;
    found.push({ rank: spans.some(([start]) => start >= at) ? 0 : 1, length: countPoints(path), path, kind, ranges: spans });
  };
  for (const dir of [...dirs].sort(byCodePoint)) consider(dir, "dir");
  for (const path of paths) consider(path, "file");
  found.sort((left, right) => left.rank - right.rank || left.length - right.length || byCodePoint(left.path, right.path));
  return found.slice(0, MAX_NAMES).map(({ path, kind, ranges }) => ({ path, kind, ranges }));
}

/** The result of an empty query: nothing, with the counts at zero. */
const NOTHING = { names: [], files: [], lines: 0, matches: 0, truncated: false, buffers: 0, unreadable: 0 };

function searchReport(session: string, args: SearchArgs, out: { files: unknown[]; lines: number; matches: number; truncated: boolean; buffers: number; unreadable: number; names: unknown[] }): SearchReport {
  const payload = {
    session_id: session, regex: args.regex, word: args.word, files: out.files.length, lines: out.lines, matches: out.matches,
    truncated: out.truncated, buffers: out.buffers, unreadable: out.unreadable, names: out.names.length,
  };
  return { name: Signal.FILES_SEARCHED, payload };
}

/** Walks the files of a search and reads each one's hits, in path order, as `_workspace_search` does. */
async function searchFiles(base: string, walked: Walked, args: SearchArgs, compiled: Compiled, pacer: Pacer): Promise<{ files: FileHits[]; tally: Tally }> {
  const tally: Tally = { lines: 0, matches: 0, truncated: walked.truncated, buffers: 0 };
  const files: FileHits[] = [];
  for (const rel of walked.paths) {
    await pacer.tick();
    const text = await textFor(base, rel, args.buffers, tally);
    if (text === null) continue;
    const lines: Hit[] = [];
    hitsOf(text, compiled, tally, lines);
    if (lines.length > 0) files.push({ path: rel, lines });
    if (tally.lines === MAX_LINES && tally.truncated) break;
  }
  return { files, tally };
}

/** `_workspace_search` for a resolved folder, answered as `_session_search` answers it. Null for whatever the daemon is to answer. */
export async function readSearch(base: string, args: SearchArgs, session: string, signal: AbortSignal): Promise<SearchSuccess | null> {
  try {
    if (args.q === "") return { body: jsonText(NOTHING), report: searchReport(session, args, NOTHING) };
    const compiled = compileQuery(args);
    const walked = await walkFiles(base, { include: searchGlobs(args.include), exclude: searchGlobs(args.exclude) });
    const names = nameMatches(walked.paths, compiled);
    const { files, tally } = await searchFiles(base, walked, args, compiled, new Pacer(signal));
    const out = { names, files, lines: tally.lines, matches: tally.matches, truncated: tally.truncated, buffers: tally.buffers, unreadable: walked.unreadable };
    return { body: jsonText(out), report: searchReport(session, args, out) };
  } catch { return null; }
}

// ── replace ───────────────────────────────────────────────────────────────────────────────────────

/** `_expand_replacement`: a regex replacement as editors write it: `$1`-`$99`, `$&` the match, `$$` a dollar, `\n`, `\t` and `\\`; any other
 *  text as written. Python reads two characters after a `$` with `str.isdigit`, which holds for digits outside ASCII; those are the daemon's. */
export function expandReplacement(template: string, found: RegExpExecArray, groups: number): string {
  const out: string[] = [];
  let at = 0;
  while (at < template.length) {
    const char = template[at];
    const next = template[at + 1] ?? "";
    if (char === "$") at = expandDollar(template, at, next, found, groups, out);
    else if (char === "\\" && next in ESCAPED) { out.push(ESCAPED[next]); at += 2; }
    else { out.push(char); at += 1; }
  }
  return out.join("");
}

/** The backslash escapes `_expand_replacement` reads. */
const ESCAPED: Record<string, string> = { n: "\n", t: "\t", "\\": "\\" };

/** The branches of `_expand_replacement` that begin with `$`: returns where it goes on from. */
function expandDollar(template: string, at: number, next: string, found: RegExpExecArray, groups: number, out: string[]): number {
  if (/[^\x00-\x7f]/.test(template.slice(at + 1, at + 3))) throw new Unsupported("a character after `$` that Python's isdigit reads");
  if (next === "$") { out.push("$"); return at + 2; }
  if (next === "&") { out.push(found[0]); return at + 2; }
  if (/^[0-9]$/.test(next)) {
    const two = template.slice(at + 1, at + 3);
    const k = /^[0-9]+$/.test(two) && Number(two) <= groups ? Number(two) : Number(next);
    if (k > 0 && k <= groups) { out.push(found[k] ?? ""); return at + 1 + String(k).length; }
  }
  out.push("$");
  return at + 1;
}

/** `_replaced`: the text with its matches replaced line by line, and how many: every match, the matches on one line, or the index-th match on that line. */
export function replaceIn(text: string, compiled: Compiled, args: ReplaceArgs): { text: string; count: number } {
  const out: string[] = [];
  let done = 0;
  let number = 0;
  for (const [body, end] of pyLines(text)) {
    number += 1;
    if (args.line !== null && number !== args.line) { out.push(body + end); continue; }
    const result = replaceLine(body, compiled, args);
    done += result.count;
    out.push(result.text + end);
  }
  return { text: out.join(""), count: done };
}

/** One line's `rx.sub(sub, body)`. */
function replaceLine(body: string, compiled: Compiled, args: ReplaceArgs): { text: string; count: number } {
  if (compiled.avoid?.test(body)) throw new Unsupported("a text that holds a character the two engines read differently");
  const { rx } = compiled;
  const pieces: string[] = [];
  let from = 0;
  let seen = 0;
  let count = 0;
  rx.lastIndex = 0;
  for (let found = rx.exec(body); found !== null; found = rx.exec(body)) {
    if (found[0].length === 0) throw new Unsupported("an empty match");
    pieces.push(body.slice(from, found.index));
    from = found.index + found[0].length;
    seen += 1;
    if (args.index !== null && seen - 1 !== args.index) { pieces.push(found[0]); continue; }
    count += 1;
    pieces.push(compiled.regex ? expandReplacement(args.replacement, found, compiled.groups) : args.replacement);
  }
  pieces.push(body.slice(from));
  return { text: pieces.join(""), count };
}

/** The paths a replace works over: the one `path`, or every file the search walk reaches. */
async function replacePaths(base: string, args: ReplaceArgs): Promise<string[]> {
  if (args.path !== null) {
    if (await resolveWithin(base, args.path) === null) throw new Unsupported("a path outside the workspace");
    return [args.path];
  }
  return (await walkFiles(base, { include: searchGlobs(args.include), exclude: searchGlobs(args.exclude) })).paths;
}

interface Replaced { path: string; text: string; before: string; sha256: string; replaced: number; buffer: boolean }

/** One path's replace: the buffer's text when the editor sent one (with the hash of the file on disk), else the file's. Null when there is nothing to replace in. */
async function replaceFile(base: string, rel: string, compiled: Compiled, args: ReplaceArgs): Promise<Replaced | null> {
  const disk = await readText(under(base, rel));
  const buffer = args.buffers.get(rel);
  const before = buffer ?? disk?.text;
  if (before === undefined) return null;
  const result = replaceIn(before, compiled, args);
  if (result.count === 0) return null;
  const sha256 = disk === null ? "" : createHash("sha256").update(disk.data).digest("hex");
  return { path: rel, text: result.text, before, sha256, replaced: result.count, buffer: buffer !== undefined };
}

/** `_workspace_replace` for a resolved folder, answered as `_session_search_replace` answers it. Null for whatever the daemon is to answer. */
export async function readReplace(base: string, args: ReplaceArgs, session: string, signal: AbortSignal): Promise<SearchSuccess | null> {
  try {
    if (args.q === "") {
      await replacePaths(base, args); // an empty query replaces nothing, and the daemon still refuses a path outside the workspace or a glob it cannot read
      return replaceResult(session, args.scope, [], 0);
    }
    const compiled = compileQuery(args);
    if (args.regex && compiled.capturesQuantified && args.replacement.includes("$")) throw new Unsupported("a group under a quantifier that the replacement may read");
    const pacer = new Pacer(signal);
    const files: Replaced[] = [];
    let total = 0;
    for (const rel of await replacePaths(base, args)) {
      await pacer.tick();
      const done = await replaceFile(base, rel, compiled, args);
      if (done === null) continue;
      files.push(done);
      total += done.replaced;
    }
    return replaceResult(session, args.scope, files, total);
  } catch { return null; }
}

/** The answer of a replace and the tag the daemon writes with it. */
function replaceResult(session: string, scope: FilesReplacePreparedScope, files: readonly Replaced[], replaced: number): SearchSuccess {
  const payload = { session_id: session, scope, files: files.length, replaced };
  return { body: jsonText({ files, replaced }), report: { name: Signal.FILES_REPLACE_PREPARED, payload } };
}

// ── off the loop (sprint 718) ─────────────────────────────────────────────────────────────────────

/** One search or replace as the loop receives it: the route, the workspace, the request's query and its body, unparsed (a body of any size is parsed in
 *  the Worker, not on the loop). */
export interface SearchJob { kind: "search" | "replace"; base: string; query: ReadonlyMap<string, string>; body: string | undefined; session: string }

/** What runs a job: the success, or null for whatever the daemon is to answer (and for a job that was cancelled). */
export type SearchRunner = (job: SearchJob, signal: AbortSignal) => Promise<SearchSuccess | null>;

/** A job on the calling thread: the request's parsing and the walk, the reads and the matches. The Worker's whole work; a harness plants it on the loop
 *  to show the stall the Worker removes. */
export async function runSearchJob(job: SearchJob, signal: AbortSignal): Promise<SearchSuccess | null> {
  try {
    if (job.kind === "search") return await readSearch(job.base, job.body === undefined ? searchArgsFromQuery(job.query) : searchArgsFromBody(job.body), job.session, signal);
    return job.body === undefined ? null : await readReplace(job.base, replaceArgsFromBody(job.body), job.session, signal);
  } catch { return null; }
}

/** One Worker the pool holds, and when it was told to stop (null for one that was not). */
interface Slot { worker: Worker; killedAt: number | null; idleTimer: NodeJS.Timeout | null }

export interface SearchWorkerOptions {
  /** How many finished Workers wait for the next job. A Worker that ran a job to its end is reused; one that was cancelled is gone. */
  maxIdle?: number;
  /** How long a Worker waits unused before it ends. */
  idleMs?: number;
  /** The Worker's heap limit (`resourceLimits.maxOldGenerationSizeMb`). Reaching it ends that Worker and not the host. */
  memoryMb?: number;
  /** The Worker's entry file: `search_worker.js` beside this file when compiled, `search_worker.ts` when run from source. */
  entry?: string;
}

/** What the pool has done, for the tests and the load gates. `killExitMs`: from `terminate()` to the Worker's `exit` event, for each cancelled job. */
export interface SearchWorkerStats { spawned: number; exited: number; busy: number; idle: number; killed: number; killExitMs: number[] }

const MAX_IDLE = 1;
const IDLE_MS = 30_000;
/** A search holds one file's text and its hits at a time; a Worker that reaches a gigabyte is one that has run away. */
const MEMORY_MB = 1024;

/** `search_worker.js` where the host is compiled (`dist-main/service_host/`), `search_worker.ts` where it runs from source under `tsx` (a Worker takes the
 *  parent's `execArgv`, which carries `tsx`'s loader). */
function workerEntry(): string {
  const compiled = path.join(__dirname, "search_worker.js");
  return existsSync(compiled) ? compiled : path.join(__dirname, "search_worker.ts");
}

/** Runs each search and replace in a Worker thread, so a match that never ends stops one thread and not the host's loop. One job a Worker; a cancel
 *  terminates it. A Worker that finishes its job waits for the next (a cold start costs more than a message), up to `maxIdle`. */
export class SearchWorkers {
  private readonly idle: Slot[] = [];
  private readonly maxIdle: number;
  private readonly idleMs: number;
  private readonly memoryMb: number;
  private readonly entry: string;
  private busy = 0;
  private spawned = 0;
  private exited = 0;
  private killed = 0;
  private readonly killExitMs: number[] = [];

  constructor(options: SearchWorkerOptions = {}) {
    this.maxIdle = options.maxIdle ?? MAX_IDLE;
    this.idleMs = options.idleMs ?? IDLE_MS;
    this.memoryMb = options.memoryMb ?? MEMORY_MB;
    this.entry = options.entry ?? workerEntry();
  }

  stats(): SearchWorkerStats {
    return { spawned: this.spawned, exited: this.exited, busy: this.busy, idle: this.idle.length, killed: this.killed, killExitMs: [...this.killExitMs] };
  }

  /** The job, answered by a Worker. A cancelled job answers null and its Worker ends; a Worker that cannot start, throws or runs out of memory
   *  answers null, which is the daemon's to answer. */
  readonly run: SearchRunner = (job, signal) => {
    if (signal.aborted) return Promise.resolve(null);
    const slot = this.take();
    if (slot === null) return Promise.resolve(null);
    return new Promise<SearchSuccess | null>((resolve) => this.start(slot, job, signal, resolve));
  };

  /** Ends every Worker that is waiting. A busy one ends with its job. */
  close(): void {
    for (const slot of [...this.idle]) this.retire(slot);
  }

  private start(slot: Slot, job: SearchJob, signal: AbortSignal, resolve: (done: SearchSuccess | null) => void): void {
    const { worker } = slot;
    this.busy += 1;
    let over = false;
    const finish = (done: SearchSuccess | null, reusable: boolean): void => {
      if (over) return;
      over = true;
      this.busy -= 1;
      signal.removeEventListener("abort", onAbort);
      worker.off("message", onMessage);
      worker.off("error", onError);
      worker.off("exit", onExit);
      if (reusable) this.park(slot);
      resolve(done);
    };
    const onMessage = (message: unknown): void => finish(doneOf(message), true);
    const onError = (): void => finish(null, false);
    const onExit = (): void => finish(null, false);
    const onAbort = (): void => { this.kill(slot); finish(null, false); };
    signal.addEventListener("abort", onAbort, { once: true });
    worker.on("message", onMessage);
    worker.on("error", onError);
    worker.on("exit", onExit);
    try { worker.postMessage(job); } catch { this.kill(slot); finish(null, false); }
  }

  private take(): Slot | null {
    const parked = this.idle.pop();
    if (parked !== undefined) {
      if (parked.idleTimer !== null) clearTimeout(parked.idleTimer);
      parked.idleTimer = null;
      parked.worker.ref();
      return parked;
    }
    return this.spawn();
  }

  private spawn(): Slot | null {
    let worker: Worker;
    try { worker = new Worker(this.entry, { resourceLimits: { maxOldGenerationSizeMb: this.memoryMb } }); } catch { return null; }
    const slot: Slot = { worker, killedAt: null, idleTimer: null };
    this.spawned += 1;
    // An error event no one listens for is thrown on the loop: a Worker that dies while it waits is the pool's to forget, not the host's to crash on.
    worker.on("error", () => undefined);
    worker.once("exit", () => this.gone(slot));
    return slot;
  }

  /** A Worker that ran its job to the end waits for the next one, or ends when enough are waiting. */
  private park(slot: Slot): void {
    if (this.idle.length >= this.maxIdle) { void slot.worker.terminate(); return; }
    slot.worker.unref();
    slot.idleTimer = setTimeout(() => { this.retire(slot); }, this.idleMs);
    slot.idleTimer.unref();
    this.idle.push(slot);
  }

  private retire(slot: Slot): void {
    this.forget(slot);
    void slot.worker.terminate();
  }

  /** `terminate()` stops the Worker's JavaScript where it is, a match included, and the thread ends. */
  private kill(slot: Slot): void {
    if (slot.killedAt !== null) return;
    slot.killedAt = performance.now();
    this.killed += 1;
    void slot.worker.terminate();
  }

  private forget(slot: Slot): void {
    const at = this.idle.indexOf(slot);
    if (at >= 0) this.idle.splice(at, 1);
    if (slot.idleTimer !== null) clearTimeout(slot.idleTimer);
    slot.idleTimer = null;
  }

  private gone(slot: Slot): void {
    this.exited += 1;
    this.forget(slot);
    if (slot.killedAt !== null) this.killExitMs.push(performance.now() - slot.killedAt);
  }
}

/** A Worker's answer: `{ done }` with the success or null; anything else is not an answer. */
function doneOf(message: unknown): SearchSuccess | null {
  if (typeof message !== "object" || message === null || !("done" in message)) return null;
  return (message as { done: SearchSuccess | null }).done;
}

/** The service host's pool: every search and replace of every window. */
export const searchWorkers = new SearchWorkers();
