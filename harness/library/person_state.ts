// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

const PERSON_STATE_NAMES = ["sessions", "recent-workspaces.json"];

interface Retarget {
  roots: string[];
  target: string;
  where: string;
}

export function sourceStateFolder(environment: NodeJS.ProcessEnv): string {
  const given = environment.PROBE_STATE_SOURCE;
  if (!given)
    throw new Error("PROBE_STATE_SOURCE=<state folder to copy> is not set; nothing is copied");
  const folder = resolve(given);
  if (!existsSync(folder) || !statSync(folder).isDirectory())
    throw new Error(`PROBE_STATE_SOURCE is not a folder: ${folder}`);
  return folder;
}

function under(path: string, root: string): boolean {
  return path === root || path.startsWith(`${root}/`);
}

function embeddedPath(text: string, root: string): string | null {
  const escaped = root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = new RegExp(`(?<![\\w./~-])${escaped}(?![\\w.-])`).exec(text);
  return found ? (text.slice(found.index).split(/[\s"'`)]/)[0] ?? root) : null;
}

function retarget(text: string, change: Retarget): string {
  const root = change.roots.find((candidate) => under(text, candidate));
  if (root) return change.target + text.slice(root.length);
  for (const candidate of change.roots) {
    const path = embeddedPath(text, candidate);
    if (path) throw new Error(`${change.where}: ${path} sits inside text and cannot be rewritten`);
  }
  return text;
}

function retargetValue(value: unknown, change: Retarget): unknown {
  if (typeof value === "string") return retarget(value, change);
  if (Array.isArray(value)) return value.map((inner) => retargetValue(inner, change));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        retarget(key, change),
        retargetValue(inner, change),
      ]),
    );
  return value;
}

function retargetJson(file: string, change: Omit<Retarget, "where">): void {
  const text = readFileSync(file, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${file}: not JSON, so it cannot be checked for paths under the source`);
  }
  const rewritten = JSON.stringify(retargetValue(parsed, { ...change, where: file }), null, 2);
  if (rewritten !== JSON.stringify(parsed, null, 2)) writeFileSync(file, rewritten);
}

function checkLink(link: string, roots: string[]): void {
  const pointed = resolve(dirname(link), readlinkSync(link));
  if (roots.some((root) => under(pointed, root)))
    throw new Error(`${link}: a link to ${pointed}, under the source, cannot be rewritten`);
}

function copiedPaths(target: string): { path: string; link: boolean }[] {
  return PERSON_STATE_NAMES.flatMap((name) => {
    const path = join(target, name);
    if (!existsSync(path)) return [];
    if (statSync(path).isFile()) return [{ path, link: false }];
    return readdirSync(path, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() || entry.isSymbolicLink())
      .map((entry) => ({ path: join(entry.parentPath, entry.name), link: entry.isSymbolicLink() }));
  });
}

export function copyPersonState(source: string, target: string): void {
  const real = realpathSync(source);
  const roots = [...new Set([resolve(source), real])];
  for (const name of PERSON_STATE_NAMES)
    if (existsSync(join(real, name)))
      cpSync(join(real, name), join(target, name), { recursive: true, verbatimSymlinks: true });
  for (const { path, link } of copiedPaths(target)) {
    if (link) checkLink(path, roots);
    else if (path.endsWith(".json")) retargetJson(path, { roots, target });
  }
}
