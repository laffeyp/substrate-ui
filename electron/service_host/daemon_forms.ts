// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/daemon_forms.ts
// Sprint 714 (connection refactor, stage 5): what the file service's route groups share, the
// daemon's own forms.
//
// `server.py` answers the file routes with Python: its `Path.resolve`, its `sorted` over strings,
// its `st_mtime` float and its `msgspec.json.encode`. The service host answers the same routes with
// the same bytes, so each group (`files.ts`: the watch and the read group; `listing.ts`: list and
// find; `git.ts`: diff; later cards: search, write) takes these forms from here and none writes its
// own copy. The module imports nothing from the others, so each can import it.
//
// Sprint 715 (the diff group) added what git.ts and files.ts both need: the file API's text
// decoding (`decode_any`, moved from files.ts, which imports git.ts and so could not be imported by
// it), Python's `splitlines` and `strip`, and the refusal a group raises for a form it does not
// read as Python does (`Unsupported`, which listing.ts had as its own).
//
// Sprint 717 (the write group) added the daemon's JSON body reader (`readJsonBody`,
// `read_json_body`), moved from search.ts, which reads a search's body and a replace's, and which
// the save's body is read by as well.

import { isUtf8 } from "node:buffer";
import { lstat, readlink } from "node:fs/promises";

/** `daemon/workspace/target.py` WRITE_TEMP_PREFIX: the server's own temporary files, which the
 * walks leave out. */
export const WRITE_TEMP_PREFIX = ".substrate-write-";

/** Python orders strings by code point. JavaScript's `<` orders by UTF-16 code unit, which differs
 *  only where a surrogate (a code point past U+FFFF) meets a code unit from U+E000 up: a code unit
 *  from U+D800 up is moved so every surrogate sorts above U+E000 to U+FFFF. */
export function byCodePoint(a: string, b: string): number {
  const shared = Math.min(a.length, b.length);
  for (let at = 0; at < shared; at += 1) {
    const left = a.charCodeAt(at);
    const right = b.charCodeAt(at);
    if (left !== right) return placed(left) - placed(right);
  }
  return a.length - b.length;
}
const placed = (unit: number): number =>
  unit < 0xd800 ? unit : unit >= 0xe000 ? unit - 0x800 : unit + 0x2000;

/** A Python float as `msgspec.json.encode` writes it: the shortest digits that read back, and `.0`
 * on a whole number. */
export class PyFloat {
  constructor(readonly value: number) {}
}
const pyFloat = (value: number): string => {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
};

/** `msgspec.json.encode` for the values the answers hold: no spaces, keys in the order given, text
 * as UTF-8. */
export function jsonText(value: unknown): string {
  if (value instanceof PyFloat) return pyFloat(value.value);
  if (Array.isArray(value)) return `[${value.map(jsonText).join(",")}]`;
  if (typeof value === "object" && value !== null)
    return `{${Object.entries(value)
      .map(([key, item]) => `${JSON.stringify(key)}:${jsonText(item)}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

/** Python's `st_mtime`: whole seconds plus the nanoseconds as `nsec * 1e-9`, added as doubles, as
 * CPython's `fill_time` does. */
export function modifiedSeconds(mtimeNs: bigint): number {
  const billion = 1_000_000_000n;
  let seconds = mtimeNs / billion;
  let nanos = mtimeNs % billion;
  if (nanos < 0n) {
    seconds -= 1n;
    nanos += billion;
  }
  return Number(seconds) + Number(nanos) * 1e-9;
}

/** POSIX's own limit on links followed in one path is 32 (macOS `MAXSYMLINKS`); a path past this is
 * the daemon's to answer. */
const SYMLINKS_MAX = 40;

/** A path under way: the folders it has reached, the names still to take (last first) and the links
 * followed. */
interface Walk {
  parts: string[];
  todo: string[];
  links: number;
}

/** One name of the walk, as `os.path.realpath` takes it with `strict=False`: `..` goes up from
 *  where the walk is, a link is replaced by what it names, and a name that does not exist is kept.
 *  False when the walk gives up (too many links). */
async function walkStep(walk: Walk, name: string): Promise<boolean> {
  if (name === "" || name === ".") return true;
  if (name === "..") {
    walk.parts.pop();
    return true;
  }
  const candidate = `/${[...walk.parts, name].join("/")}`;
  const info = await lstat(candidate).catch(() => null);
  if (info === null || !info.isSymbolicLink()) {
    walk.parts.push(name);
    return true;
  }
  walk.links += 1;
  if (walk.links > SYMLINKS_MAX) return false;
  const aim = await readlink(candidate);
  if (aim.startsWith("/")) walk.parts = [];
  walk.todo.push(...aim.split("/").reverse());
  return true;
}

/** `workspace_target`: where `rel` inside the folder `base` (resolved) leads, links followed, or
 *  null when it names something outside it: an absolute path, a NUL, a path that resolves
 *  elsewhere. The folder `base` itself is inside (the daemon lists it, and reads no file there).
 *  Those the daemon refuses with 400, and it gives the text. */
export async function resolveWithin(base: string, rel: string): Promise<string | null> {
  if (rel.startsWith("/") || rel.includes("\0")) return null;
  const walk: Walk = {
    parts: base.split("/").filter((part) => part !== ""),
    todo: rel.split("/").reverse(),
    links: 0,
  };
  for (let name = walk.todo.pop(); name !== undefined; name = walk.todo.pop()) {
    if (!(await walkStep(walk, name))) return null;
  }
  const target = `/${walk.parts.join("/")}`;
  return target === base || target.startsWith(base === "/" ? "/" : `${base}/`) ? target : null;
}

/** `resolveWithin`, less `base` itself: where a file read looks. */
export async function resolveInside(base: string, rel: string): Promise<string | null> {
  const target = await resolveWithin(base, rel);
  return target !== base ? target : null;
}

// ── the file API's text (`decode_any`) ───────────────────────────────────────────────────────────

/** `daemon/text_forms.py` ATTACH_BINARY_SNIFF: a NUL byte in a file's first 8 KiB makes it binary.
 */
export const BINARY_SNIFF = 8 * 1024;

/** The 16-bit code units of UTF-16 bytes in the order given; an odd last byte is not one. */
function codeUnits(data: Buffer, bigEndian: boolean): number[] {
  const units: number[] = [];
  for (let at = 0; at + 1 < data.length; at += 2)
    units.push(bigEndian ? (data[at] << 8) | data[at + 1] : (data[at + 1] << 8) | data[at]);
  return units;
}
const isHigh = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff;
const isLow = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff;

/** UTF-16 as Python's `errors="replace"` reads it: a lone surrogate or a last odd byte is U+FFFD.
 * `clean` is false when it was one. */
export function decodeWide(data: Buffer, bigEndian: boolean): { text: string; clean: boolean } {
  const units = codeUnits(data, bigEndian);
  const pieces: string[] = [];
  let clean = data.length % 2 === 0;
  for (let at = 0; at < units.length; at += 1) {
    const unit = units[at];
    if (isHigh(unit) && isLow(units[at + 1])) {
      pieces.push(String.fromCharCode(unit, units[at + 1]));
      at += 1;
    } else if (isHigh(unit) || isLow(unit)) {
      clean = false;
      pieces.push("\ufffd");
    } else pieces.push(String.fromCharCode(unit));
  }
  if (data.length % 2 === 1) pieces.push("\ufffd");
  return { text: pieces.join(""), clean };
}

/** `data.decode("utf-16")`: the byte-order mark picks the order and is not part of the text; null
 *  for what Python refuses (an odd byte, a lone surrogate). */
function decodeUtf16Strict(data: Buffer): string | null {
  const read = decodeWide(data.subarray(2), data[0] === 0xfe);
  return read.clean ? read.text : null;
}

/** What `decode_any` names a text file's encoding. */
export type DecodedName = "UTF-8" | "UTF-16" | "Latin-1";

export const hasUtf8Mark = (data: Buffer): boolean =>
  data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf;
const hasUtf16Mark = (data: Buffer): boolean =>
  data.length >= 2 &&
  ((data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff));

/** `decode_any` (round 3 rule 3): a byte-order mark names the encoding; without one a NUL in the
 *  first 8 KiB is binary (null); otherwise UTF-8, and bytes that are not UTF-8 read one for one as
 *  Latin-1. */
export function decodeAny(data: Buffer): { text: string; name: DecodedName } | null {
  if (hasUtf8Mark(data)) return { text: data.subarray(3).toString("utf8"), name: "UTF-8" };
  const wide = hasUtf16Mark(data) ? decodeUtf16Strict(data) : null;
  if (wide !== null) return { text: wide, name: "UTF-16" };
  if (data.subarray(0, BINARY_SNIFF).includes(0)) return null;
  return isUtf8(data)
    ? { text: data.toString("utf8"), name: "UTF-8" }
    : { text: data.toString("latin1"), name: "Latin-1" };
}

// ── what Python does to a string, as far as the groups take it
// ────────────────────────────────────

/** The host cannot say it answers as the daemon does: the daemon answers. */
export class Unsupported extends Error {}

/** A name from the filesystem, which must be what Python reads: valid text. */
export function checked(name: string): string {
  if (name.includes("\ufffd")) throw new Unsupported("a name that is not valid text");
  return name;
}

/** `str.splitlines()`: breaks at `\n`, `\r`, `\r\n`, `\v`, `\f`, U+001C to U+001E, U+0085, U+2028
 * and U+2029, and no empty string after the last. */
const LINE_BREAK = /\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/u;
export function splitLines(text: string): string[] {
  const lines = text.split(LINE_BREAK);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** What `str.isspace` holds (listing.ts's `PY_SPACE_END` is this set at the end of a string). */
const PY_SPACE = "\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000";
const PY_STRIP = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, "gu");
/** `str.strip()` with no argument. */
export const pyStrip = (text: string): string => text.replace(PY_STRIP, "");

// ── the JSON body of a request (`read_json_body`) ────────────────────────────────────────────────

/** A number as the JSON reader of the body saw it written. */
export interface Lexeme {
  holder: unknown;
  key: string;
  source: string;
}

const ESCAPED_SURROGATE = /\\u[dD][89a-fA-F]/;
const NUMBER_LEXEME = /^-?\d{1,15}(?:\.\d{1,15})?(?:[eE][+-]?\d{1,2})?$/;

/** The daemon's `read_json_body` for a body the host reads: nothing is `{}`, a JSON object is
 *  itself, any other JSON is `{}`, and what msgspec or the host may read differently is
 *  `Unsupported`. The numbers are returned with the text each was written as (`line` and `index`
 *  are read as Python's `isinstance(x, int)` reads them: a whole number written with no fraction or
 *  exponent). */
export function readJsonBody(text: string): { body: Record<string, unknown>; lexemes: Lexeme[] } {
  if (text === "") return { body: {}, lexemes: [] };
  if (ESCAPED_SURROGATE.test(text)) throw new Unsupported("a body with a surrogate escape");
  const lexemes: Lexeme[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      text,
      function reviver(this: unknown, key: string, value: unknown, context?: { source?: string }) {
        if (typeof value === "number")
          lexemes.push({ holder: this, key, source: context?.source ?? "" });
        return value;
      },
    );
  } catch {
    throw new Unsupported("a body that is not JSON");
  }
  if (lexemes.some((lexeme) => !NUMBER_LEXEME.test(lexeme.source)))
    throw new Unsupported("a number the host does not read as msgspec does");
  const body =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  return { body, lexemes };
}
