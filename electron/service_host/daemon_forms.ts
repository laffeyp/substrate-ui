// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/daemon_forms.ts
// Sprint 714 (connection refactor, stage 5): what the file service's route groups share, the daemon's own forms.
//
// `server.py` answers the file routes with Python: its `Path.resolve`, its `sorted` over strings, its `st_mtime` float and its
// `msgspec.json.encode`. The service host answers the same routes with the same bytes, so each group (`files.ts`: the watch and the read
// group; `listing.ts`: list and find; later cards: diff, search, write) takes these forms from here and none writes its own copy. The
// module imports nothing from the other two, so each can import it.

import { lstat, readlink } from "node:fs/promises";

/** `server.py` WRITE_TEMP_PREFIX: the server's own temporary files, which the walks leave out. */
export const WRITE_TEMP_PREFIX = ".substrate-write-";

/** Python orders strings by code point. JavaScript's `<` orders by UTF-16 code unit, which differs only where a surrogate (a code point
 *  past U+FFFF) meets a code unit from U+E000 up: a code unit from U+D800 up is moved so every surrogate sorts above U+E000 to U+FFFF. */
export function byCodePoint(a: string, b: string): number {
  const shared = Math.min(a.length, b.length);
  for (let at = 0; at < shared; at += 1) {
    const left = a.charCodeAt(at);
    const right = b.charCodeAt(at);
    if (left !== right) return placed(left) - placed(right);
  }
  return a.length - b.length;
}
const placed = (unit: number): number => (unit < 0xd800 ? unit : unit >= 0xe000 ? unit - 0x800 : unit + 0x2000);

/** A Python float as `msgspec.json.encode` writes it: the shortest digits that read back, and `.0` on a whole number. */
export class PyFloat { constructor(readonly value: number) {} }
const pyFloat = (value: number): string => { const text = String(value); return /[.e]/.test(text) ? text : `${text}.0`; };

/** `msgspec.json.encode` for the values the answers hold: no spaces, keys in the order given, text as UTF-8. */
export function jsonText(value: unknown): string {
  if (value instanceof PyFloat) return pyFloat(value.value);
  if (Array.isArray(value)) return `[${value.map(jsonText).join(",")}]`;
  if (typeof value === "object" && value !== null) return `{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}:${jsonText(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

/** Python's `st_mtime`: whole seconds plus the nanoseconds as `nsec * 1e-9`, added as doubles, as CPython's `fill_time` does. */
export function modifiedSeconds(mtimeNs: bigint): number {
  const billion = 1_000_000_000n;
  let seconds = mtimeNs / billion;
  let nanos = mtimeNs % billion;
  if (nanos < 0n) { seconds -= 1n; nanos += billion; }
  return Number(seconds) + Number(nanos) * 1e-9;
}

/** POSIX's own limit on links followed in one path is 32 (macOS `MAXSYMLINKS`); a path past this is the daemon's to answer. */
const SYMLINKS_MAX = 40;

/** A path under way: the folders it has reached, the names still to take (last first) and the links followed. */
interface Walk { parts: string[]; todo: string[]; links: number }

/** One name of the walk, as `os.path.realpath` takes it with `strict=False`: `..` goes up from where the walk is, a link is replaced by what it
 *  names, and a name that does not exist is kept. False when the walk gives up (too many links). */
async function walkStep(walk: Walk, name: string): Promise<boolean> {
  if (name === "" || name === ".") return true;
  if (name === "..") { walk.parts.pop(); return true; }
  const candidate = `/${[...walk.parts, name].join("/")}`;
  const info = await lstat(candidate).catch(() => null);
  if (info === null || !info.isSymbolicLink()) { walk.parts.push(name); return true; }
  walk.links += 1;
  if (walk.links > SYMLINKS_MAX) return false;
  const aim = await readlink(candidate);
  if (aim.startsWith("/")) walk.parts = [];
  walk.todo.push(...aim.split("/").reverse());
  return true;
}

/** `_workspace_target`: where `rel` inside the folder `base` (resolved) leads, links followed, or null when it names something outside it: an
 *  absolute path, a NUL, a path that resolves elsewhere. The folder `base` itself is inside (the daemon lists it, and reads no file there).
 *  Those the daemon refuses with 400, and it gives the text. */
export async function resolveWithin(base: string, rel: string): Promise<string | null> {
  if (rel.startsWith("/") || rel.includes("\0")) return null;
  const walk: Walk = { parts: base.split("/").filter((part) => part !== ""), todo: rel.split("/").reverse(), links: 0 };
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
