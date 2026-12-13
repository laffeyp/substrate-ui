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

export const WRITE_TEMP_PREFIX = ".substrate-write-";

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

export class PyFloat {
  constructor(readonly value: number) {}
}
const pyFloat = (value: number): string => {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
};

export function jsonText(value: unknown): string {
  if (value instanceof PyFloat) return pyFloat(value.value);
  if (Array.isArray(value)) return `[${value.map(jsonText).join(",")}]`;
  if (typeof value === "object" && value !== null)
    return `{${Object.entries(value)
      .map(([key, item]) => `${JSON.stringify(key)}:${jsonText(item)}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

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

const SYMLINKS_MAX = 40;

interface Walk {
  parts: string[];
  todo: string[];
  links: number;
}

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

export async function resolveInside(base: string, rel: string): Promise<string | null> {
  const target = await resolveWithin(base, rel);
  return target !== base ? target : null;
}

export const BINARY_SNIFF = 8 * 1024;

function codeUnits(data: Buffer, bigEndian: boolean): number[] {
  const units: number[] = [];
  for (let at = 0; at + 1 < data.length; at += 2)
    units.push(bigEndian ? (data[at] << 8) | data[at + 1] : (data[at + 1] << 8) | data[at]);
  return units;
}
const isHigh = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff;
const isLow = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff;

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

function decodeUtf16Strict(data: Buffer): string | null {
  const read = decodeWide(data.subarray(2), data[0] === 0xfe);
  return read.clean ? read.text : null;
}

export type DecodedName = "UTF-8" | "UTF-16" | "Latin-1";

export const hasUtf8Mark = (data: Buffer): boolean =>
  data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf;
const hasUtf16Mark = (data: Buffer): boolean =>
  data.length >= 2 &&
  ((data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff));

export function decodeAny(data: Buffer): { text: string; name: DecodedName } | null {
  if (hasUtf8Mark(data)) return { text: data.subarray(3).toString("utf8"), name: "UTF-8" };
  const wide = hasUtf16Mark(data) ? decodeUtf16Strict(data) : null;
  if (wide !== null) return { text: wide, name: "UTF-16" };
  if (data.subarray(0, BINARY_SNIFF).includes(0)) return null;
  return isUtf8(data)
    ? { text: data.toString("utf8"), name: "UTF-8" }
    : { text: data.toString("latin1"), name: "Latin-1" };
}

export class Unsupported extends Error {}

export function checked(name: string): string {
  if (name.includes("\ufffd")) throw new Unsupported("a name that is not valid text");
  return name;
}

const LINE_BREAK = /\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/u;
export function splitLines(text: string): string[] {
  const lines = text.split(LINE_BREAK);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

const PY_SPACE = "\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000";
const PY_STRIP = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, "gu");
export const pyStrip = (text: string): string => text.replace(PY_STRIP, "");

export interface Lexeme {
  holder: unknown;
  key: string;
  source: string;
}

const ESCAPED_SURROGATE = /\\u[dD][89a-fA-F]/;
const NUMBER_LEXEME = /^-?\d{1,15}(?:\.\d{1,15})?(?:[eE][+-]?\d{1,2})?$/;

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
