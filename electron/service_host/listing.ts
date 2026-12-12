// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/listing.ts
// Sprint 714 (connection refactor, stage 5): the file service's listing group, the three routes
// that read a workspace's names.
//
//   GET /api/session/<id>/files?dir=<rel>        `daemon/workspace/listing.py` `workspace_list`:
//                                                one folder's entries (kind, size, modified time),
//                                                folders first, each group by name without case; a
//                                                link is listed as a link and not followed; a
//                                                write's temporary file is left out.
//   GET /api/session/<id>/files/list             `workspace_files`: every file of the workspace in
//                                                path order, the search's walk (below).
//   GET /api/session/<id>/files/find?q=&fuzzy=1  `workspace_find_names`: the files (at most 512)
//                                                and folders whose name holds the query, case
//                                                ignored.
//
// The search's walk is the daemon's: each folder's `.gitignore` and `.ignore` apply whether or not
// the workspace is a git repository, read as `server.py` reads them (`_Glob`, `_ignore_rules`: the
// last pattern that matches decides, `!` re-includes; not git's full rule); VS Code's skipped names
// (`.git`, `.svn`, `.hg`, `.jj`, `.DS_Store`, `Thumbs.db`) and folders (`node_modules`,
// `bower_components`) and the server's own temporary files are left out, a link is left out whole,
// and the walk stops at 50,000 files and says so. A folder it cannot read is counted, not listed.
// No git process runs for any of the three routes: the git status dots the tree draws come from
// `/diff`, which a later card moves.
//
// The host answers only what it can answer as the daemon does. The daemon reads Python's regular
// expressions, `str.lower`, `str.splitlines` and `str.rstrip`; each is ported here for the forms it
// is known to match (below), and a form that is not known is refused as `Unsupported`, which
// becomes a null answer: the window host asks the daemon, which answers it with its own text and
// its own trace. What is refused:
//   - an ignore file that is not valid UTF-8 (Python reads it with replacement);
//   - a character class in a pattern that is not letters, digits, `_` and `.` in single characters
//     and ordered ranges (Python's class syntax and JavaScript's differ at `]` first, nested sets,
//     escapes and set operators);
//   - a name or query holding U+FFFD (Python holds an undecodable name as a lone surrogate), or one
//     of the 28 code points whose lower case the daemon's Python (3.14.4, Unicode 16.0) does not
//     map and the host's JavaScript (ICU 78.2, Unicode 17.0) does: U+16EA0 to U+16EB8, U+A7CE,
//     U+A7D2 and U+A7D4 (WORKING_AGREEMENT.md, "Node 24.22.0: the listing routes");
//   - a modified time within a thousandth of a second of the epoch but not at it (JavaScript and
//     Python write such a float differently).

import { isUtf8 } from "node:buffer";
import type { Dirent } from "node:fs";
import { lstat, readFile, readdir, realpath, stat } from "node:fs/promises";
import * as path from "node:path";
import { Signal, type SignalPayloads } from "../signals.gen";
import {
  PyFloat,
  Unsupported,
  WRITE_TEMP_PREFIX,
  byCodePoint,
  checked,
  jsonText,
  modifiedSeconds,
  pyStrip,
  resolveWithin,
  splitLines,
} from "./daemon_forms";

/** What a listing that succeeded reports to the trace, as the daemon wrote it. */
export type ListingReport =
  | { name: Signal.FILES_LISTED; payload: SignalPayloads[Signal.FILES_LISTED] }
  | { name: Signal.FILES_LISTED_ALL; payload: SignalPayloads[Signal.FILES_LISTED_ALL] }
  | { name: Signal.FILES_FOUND; payload: SignalPayloads[Signal.FILES_FOUND] };

/** A listing that succeeded: the daemon's body, and the tag the daemon wrote with it. */
interface ListingSuccess {
  body: string;
  report: ListingReport;
}

/** `daemon/workspace/listing.py` WORKSPACE_SKIP_NAMES, WORKSPACE_SKIP_DIRS, WORKSPACE_IGNORE_FILES,
 * WORKSPACE_WALK_MAX_FILES and WORKSPACE_FIND_MAX_FILES. */
const SKIP_NAMES: ReadonlySet<string> = new Set([
  ".git",
  ".svn",
  ".hg",
  ".jj",
  ".DS_Store",
  "Thumbs.db",
]);
const SKIP_DIRS: ReadonlySet<string> = new Set(["node_modules", "bower_components"]);
const IGNORE_FILES = [".gitignore", ".ignore"];
const WALK_MAX_FILES = 50_000;
const FIND_MAX_FILES = 512;
/** How many names `lstat` is asked about at once in one folder. */
const STAT_BATCH = 256;

// ── what Python does to a string, as far as the host takes it
// ─────────────────────────────────────

/** The code points `str.lower` leaves alone in Python 3.14.4 (Unicode 16.0) and `toLowerCase` maps
 *  in ICU 78.2 (Unicode 17.0): measured over every code point on 2026-12-05 (U+16EA0 to U+16EB8,
 *  U+A7CE, U+A7D2, U+A7D4; no other difference, the final-sigma and dotted-I cases included). */
const LOWER_DIFFERS = /[\u{16EA0}-\u{16EB8}\u{A7CE}\u{A7D2}\u{A7D4}]/u;

/** `name.lower()`, or a refusal for a name whose Python form the host cannot give. */
function pyLower(name: string): string {
  if (name.includes("\ufffd") || LOWER_DIFFERS.test(name))
    throw new Unsupported("a name the host cannot lower as Python does");
  return name.toLowerCase();
}

/** The characters `str.isspace` holds, at the end of a string for `rstrip()`. */
const PY_SPACE_END = /[\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/u;

// ── the ignore rules
// ──────────────────────────────────────────────────────────────────────────────

/** One gitignore-style pattern read from a file in folder `base` (`_Glob`). */
export interface Glob {
  negate: boolean;
  dirOnly: boolean;
  anchored: boolean;
  base: string;
  rx: RegExp;
}

/** A character the pattern takes literally, as a JavaScript regular expression takes it
 * (`re.escape`'s other half). */
const literal = (char: string): string => (/[\\^$.*+?()[\]{}|/]/.test(char) ? `\\${char}` : char);

/** A `[...]` class of a pattern: single letters, digits, `_` and `.`, and ordered ranges of letters
 * or digits. Anything else is Python's. */
function classSource(body: string, negated: boolean): string {
  if (!/^(?:[A-Za-z0-9_.]|[A-Za-z0-9]-[A-Za-z0-9])+$/.test(body))
    throw new Unsupported("a character class the host does not read");
  for (const range of body.matchAll(/([A-Za-z0-9])-([A-Za-z0-9])/g)) {
    if (range[1] > range[2]) throw new Unsupported("a character range out of order");
  }
  return `[${negated ? "^" : ""}${body}]`;
}

/** A pattern piece's regular-expression source and the index of the character after it. */
interface Piece {
  source: string;
  next: number;
}

/** `**` at `chars[at]`: `**` and `/` together are any run of folders; a `**` with no `/` after it
 * is everything below. */
function doubleStar(chars: readonly string[], at: number): Piece {
  const folders = chars[at + 2] === "/";
  return { source: folders ? "(?:.*/)?" : ".*", next: at + (folders ? 3 : 2) };
}

/** The `[...]` at `chars[at]` (`[!...]` and `[^...]` are negated), or null for a `[` with no `]`
 * after it, which is a literal `[`. */
function classAt(chars: readonly string[], at: number): Piece | null {
  const mark = chars[at + 1];
  const end = chars.indexOf("]", mark === "!" || mark === "^" ? at + 2 : at + 1);
  if (end < 0) return null;
  const body = chars.slice(at + 1, end).join("");
  const negated = body.startsWith("!") || body.startsWith("^");
  return { source: classSource(negated ? body.slice(1) : body, negated), next: end + 1 };
}

/** A character that is neither `[` nor `\\`: `*` stops at `/`, `?` is one character that is not
 * `/`, any other is itself. */
const single = (char: string): string =>
  char === "*" ? "[^/]*" : char === "?" ? "[^/]" : literal(char);

/** `_glob_regex`'s step at `chars[at]`. */
function piece(chars: readonly string[], at: number): Piece {
  const char = chars[at];
  if (char === "*" && chars[at + 1] === "*") return doubleStar(chars, at);
  if (char === "[") return classAt(chars, at) ?? { source: literal(char), next: at + 1 };
  if (char === "\\" && at + 1 < chars.length)
    return { source: literal(chars[at + 1]), next: at + 2 };
  return { source: single(char), next: at + 1 };
}

/** `_glob_regex`: a gitignore(5) glob as a regular expression over a `/`-separated path. `*` and
 *  `?` stop at `/`, `**` followed by `/` is any run of folders, a trailing `**` is everything
 *  below, `[...]` is a class, `\x` is the literal x. */
function globSource(pattern: string): string {
  const chars = Array.from(pattern);
  const out: string[] = [];
  for (let at = 0; at < chars.length;) {
    const step = piece(chars, at);
    out.push(step.source);
    at = step.next;
  }
  return out.join("");
}

/** `_Glob.__init__`. */
function makeGlob(line: string, base: string): Glob {
  const negate = line.startsWith("!");
  let pattern = negate ? line.slice(1) : line;
  if (pattern.startsWith("\\!") || pattern.startsWith("\\#")) pattern = pattern.slice(1);
  const dirOnly = pattern.endsWith("/");
  pattern = pattern.replace(/\/+$/, "");
  const anchored = pattern.includes("/");
  pattern = pattern.replace(/^\/+/, "");
  let rx: RegExp;
  try {
    rx = new RegExp(`^(?:${globSource(pattern)})$`, "su");
  } catch (err) {
    throw err instanceof Unsupported ? err : new Unsupported("a pattern the host cannot compile");
  }
  return { negate, dirOnly, anchored, base, rx };
}

/** `_Glob.matches`. */
function matches(rule: Glob, rel: string, isDir: boolean): boolean {
  if (rule.dirOnly && !isDir) return false;
  let subject = rel;
  if (rule.base !== "") {
    if (!rel.startsWith(`${rule.base}/`)) return false;
    subject = rel.slice(rule.base.length + 1);
  }
  return rule.rx.test(rule.anchored ? subject : subject.slice(subject.lastIndexOf("/") + 1));
}

/** `_ignore_rules`: the folder's `.gitignore` then `.ignore`, each line not blank and not a
 * comment; a file that cannot be read has no rules. */
async function ignoreRules(folder: string, base: string): Promise<Glob[]> {
  const rules: Glob[] = [];
  for (const name of IGNORE_FILES) {
    const data = await readFile(path.join(folder, name)).catch(() => null);
    if (data === null) continue;
    if (!isUtf8(data)) throw new Unsupported("an ignore file that is not UTF-8");
    for (const raw of splitLines(data.toString("utf8"))) {
      const line = raw.endsWith("\\ ") ? raw : raw.replace(PY_SPACE_END, "");
      if (line !== "" && !line.startsWith("#")) rules.push(makeGlob(line, base));
    }
  }
  return rules;
}

/** `_ignored`: the last pattern that matches decides, and `!` re-includes. */
function ignored(rules: readonly Glob[], rel: string, isDir: boolean): boolean {
  let out = false;
  for (const rule of rules) if (matches(rule, rel, isDir)) out = !rule.negate;
  return out;
}

/** `_globs` (sprint 716): the search's "files to include" and "files to exclude": comma-separated
 *  globs, each read as an ignore pattern with the workspace as its base, a leading `./` anchoring
 *  it. A glob the host does not read as Python does is `Unsupported`, as one in an ignore file is.
 */
export function searchGlobs(spec: string): Glob[] {
  const out: Glob[] = [];
  for (const part of spec.split(",")) {
    const stripped = pyStrip(part);
    const pattern = stripped.startsWith("./") ? `/${stripped.slice(2)}` : stripped;
    if (pattern !== "") out.push(makeGlob(pattern, ""));
  }
  return out;
}

/** The search's own filters on the walk (`workspace_files`' `include` and `exclude`). */
export interface WalkFilters {
  include: readonly Glob[];
  exclude: readonly Glob[];
}
const NO_FILTERS: WalkFilters = { include: [], exclude: [] };

/** `included` in `workspace_files`: with an include glob, a file is kept when it or one of its
 * folders matches. */
function included(globs: readonly Glob[], rel: string): boolean {
  if (globs.length === 0) return true;
  const parts = rel.split("/");
  return globs.some((glob) =>
    parts.some((_, at) => matches(glob, parts.slice(0, at + 1).join("/"), at + 1 < parts.length)),
  );
}

// ── the walk
// ──────────────────────────────────────────────────────────────────────────────────────

/** What `workspace_files` returns, and the count of folders it could not read. */
export interface Walked {
  paths: string[];
  truncated: boolean;
  unreadable: number;
}

/** One walk of a workspace, folders in name order and each folder's files and folders as they come,
 * so the 50,000-file cut falls where the daemon's falls. */
class Walker {
  readonly found: string[] = [];
  cut = false;
  unreadable = 0;

  constructor(
    private readonly max: number,
    private readonly filters: WalkFilters = NO_FILTERS,
  ) {}

  /** `walk` in `workspace_files`. */
  async visit(folder: string, relDir: string, inherited: readonly Glob[]): Promise<void> {
    const rules = [...inherited, ...(await ignoreRules(folder, relDir))];
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => null);
    if (entries === null) {
      this.unreadable += 1;
      return;
    }
    entries.sort((left, right) => byCodePoint(left.name, right.name));
    for (const entry of entries) {
      if (this.cut) return;
      await this.take(folder, relDir, entry, rules);
    }
  }

  private async take(
    folder: string,
    relDir: string,
    entry: Dirent,
    rules: readonly Glob[],
  ): Promise<void> {
    const name = checked(entry.name);
    if (SKIP_NAMES.has(name) || name.startsWith(WRITE_TEMP_PREFIX) || entry.isSymbolicLink())
      return;
    const rel = relDir === "" ? name : `${relDir}/${name}`;
    const isDir = entry.isDirectory();
    if (
      leftOut(rules, name, rel, isDir) ||
      this.filters.exclude.some((glob) => matches(glob, rel, isDir))
    )
      return;
    if (isDir) await this.visit(path.join(folder, name), rel, rules);
    else if (entry.isFile() && included(this.filters.include, rel)) this.add(rel);
  }

  /** A file the walk keeps; the 50,001st stops the walk. */
  private add(rel: string): void {
    if (this.found.length === this.max) this.cut = true;
    else this.found.push(rel);
  }
}

/** A folder the walk does not enter or a file it does not keep: a skipped folder, or a name the
 * ignore rules take. */
const leftOut = (rules: readonly Glob[], name: string, rel: string, isDir: boolean): boolean =>
  (isDir && SKIP_DIRS.has(name)) || ignored(rules, rel, isDir);

/** `workspace_files` for a resolved folder: every searchable file, relative and `/`-separated, in
 *  path order. The search passes its include and exclude globs (sprint 716). */
export async function walkFiles(base: string, filters: WalkFilters = NO_FILTERS): Promise<Walked> {
  const walker = new Walker(WALK_MAX_FILES, filters);
  await walker.visit(base, "", []);
  return {
    paths: walker.found.sort(byCodePoint),
    truncated: walker.cut,
    unreadable: walker.unreadable,
  };
}

// ── the three routes
// ──────────────────────────────────────────────────────────────────────────────

/** One entry of a folder, and the key it sorts by. */
interface Entry {
  name: string;
  kind: "dir" | "file" | "link";
  size: number;
  modified: PyFloat;
  lower: string;
}

/** `workspace_list`'s entry for one name: its kind, size and modified time from `lstat`. */
async function entryOf(dir: string, name: string): Promise<Entry> {
  const info = await lstat(path.join(dir, name), { bigint: true });
  const modified = modifiedSeconds(info.mtimeNs);
  if (modified !== 0 && Math.abs(modified) < 1e-3)
    throw new Unsupported("a modified time next to the epoch");
  const kind = info.isSymbolicLink() ? "link" : info.isDirectory() ? "dir" : "file";
  return {
    name,
    kind,
    size: Number(info.size),
    modified: new PyFloat(modified),
    lower: pyLower(name),
  };
}

/** `entries.sort(key=lambda e: (e["kind"] != "dir", e["name"].lower(), e["name"]))`. */
const byEntry = (left: Entry, right: Entry): number =>
  Number(left.kind !== "dir") - Number(right.kind !== "dir") ||
  byCodePoint(left.lower, right.lower) ||
  byCodePoint(left.name, right.name);

/** The folder `rel` names inside `base`, resolved, when it is a folder the host is sure of: the
 * resolved path must be the path `realpath` gives. */
async function folderIn(base: string, rel: string): Promise<string | null> {
  const target = await resolveWithin(base, rel === "" ? "." : rel);
  if (target === null) return null;
  const info = await stat(target).catch(() => null);
  if (info === null || !info.isDirectory()) return null;
  return (await realpath(target).catch(() => null)) === target ? target : null;
}

/** `workspace_list`: one folder's entries. Null for whatever the daemon is to answer (a path
 * outside the workspace or not a folder, a folder it cannot read). */
export async function listFolder(
  base: string,
  rel: string,
  session: string,
): Promise<ListingSuccess | null> {
  try {
    const target = await folderIn(base, rel);
    if (target === null) return null;
    const names = (await readdir(target))
      .map(checked)
      .filter((name) => !name.startsWith(WRITE_TEMP_PREFIX));
    const entries: Entry[] = [];
    for (let at = 0; at < names.length; at += STAT_BATCH) {
      entries.push(
        ...(await Promise.all(
          names.slice(at, at + STAT_BATCH).map((name) => entryOf(target, name)),
        )),
      );
    }
    entries.sort(byEntry);
    const dir = target === base ? "" : target.slice(base === "/" ? 1 : base.length + 1);
    const listed = entries.map(({ name, kind, size, modified }) => ({
      name,
      kind,
      size,
      modified,
    }));
    return {
      body: jsonText({ dir, entries: listed }),
      report: {
        name: Signal.FILES_LISTED,
        payload: { session_id: session, entries: entries.length },
      },
    };
  } catch {
    return null;
  }
}

/** `session_files_list`: every file the search's walk reaches, for quick open. */
export async function listAll(base: string, session: string): Promise<ListingSuccess | null> {
  try {
    const { paths, truncated, unreadable } = await walkFiles(base);
    const payload = { session_id: session, files: paths.length, truncated, unreadable };
    return {
      body: jsonText({ files: paths, truncated, unreadable }),
      report: { name: Signal.FILES_LISTED_ALL, payload },
    };
  } catch {
    return null;
  }
}

/** `_name_regex`: what the lower-cased name must hold: the query, or its characters in order with
 * no line break between (`.*` is not DOTALL). */
function nameTest(query: string, fuzzy: boolean): (name: string) => boolean {
  const needle = pyLower(query);
  if (!fuzzy) return (name) => name.includes(needle);
  const rx = new RegExp(Array.from(needle).map(literal).join("[^\\n]*"), "u");
  return (name) => rx.test(name);
}

/** `workspace_find_names` over the walked paths: the matching files (at most 512, in path order),
 * the matching folders, and whether more matched. */
function matchNames(
  paths: readonly string[],
  test: (name: string) => boolean,
): { files: string[]; folders: string[]; cut: boolean } {
  const lowers = new Map<string, string>();
  const matched = (part: string): boolean => {
    let lower = lowers.get(part);
    if (lower === undefined) {
      lower = pyLower(part);
      lowers.set(part, lower);
    }
    return test(lower);
  };
  const files: string[] = [];
  const folders = new Set<string>();
  let cut = false;
  for (const rel of paths) {
    const parts = rel.split("/");
    for (let depth = 1; depth < parts.length; depth += 1)
      if (matched(parts[depth - 1])) folders.add(parts.slice(0, depth).join("/"));
    if (!matched(parts[parts.length - 1])) continue;
    if (files.length === FIND_MAX_FILES) cut = true;
    else files.push(rel);
  }
  return { files, folders: [...folders].sort(byCodePoint), cut };
}

/** What `workspace_find_names` answers. */
interface Found {
  files: string[];
  folders: string[];
  truncated: boolean;
  unreadable: number;
}

/** `workspace_find_names`: an empty query finds nothing and walks nothing. */
async function findIn(base: string, query: string, fuzzy: boolean): Promise<Found> {
  if (query === "") return { files: [], folders: [], truncated: false, unreadable: 0 };
  const walked = await walkFiles(base);
  const found = matchNames(walked.paths, nameTest(query, fuzzy));
  return {
    files: found.files,
    folders: found.folders,
    truncated: walked.truncated || found.cut,
    unreadable: walked.unreadable,
  };
}

/** `session_find_names`: the files and folders whose name holds `query`, case ignored. */
export async function findNames(
  base: string,
  query: string,
  fuzzy: boolean,
  session: string,
): Promise<ListingSuccess | null> {
  try {
    const { files, folders, truncated, unreadable } = await findIn(base, query, fuzzy);
    const payload = {
      session_id: session,
      fuzzy,
      name_length: Array.from(query).length,
      files: files.length,
      folders: folders.length,
      truncated,
      unreadable,
    };
    return {
      body: jsonText({ files, folders, truncated, unreadable }),
      report: { name: Signal.FILES_FOUND, payload },
    };
  } catch {
    return null;
  }
}
