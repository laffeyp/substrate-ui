// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A workspace's files at one moment, each with the time and size it had, and the changes between
// two such moments.
//
// The walk is the daemon's: names in code-point order, a link listed as a file and not followed,
// `.git` folders and a save's temporary files left out, and a stop at `WATCH_MAX_FILES`.

import type * as fs from "node:fs";
import { lstat, readdir, stat } from "node:fs/promises";
import * as path from "node:path";
import { WRITE_TEMP_PREFIX, byCodePoint } from "./daemon_forms";

export const WATCH_MAX_FILES = 20_000;

export type Snapshot = Map<string, string>;

async function sortEntries(
  dir: string,
  entries: fs.Dirent[],
): Promise<{ files: string[]; folders: string[] }> {
  const files: string[] = [];
  const folders: string[] = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      if (
        entry.name === ".git" &&
        (await stat(path.join(dir, entry.name)).then(
          (s) => s.isDirectory(),
          () => false,
        ))
      )
        continue;
      files.push(entry.name);
    } else if (entry.isDirectory()) {
      if (entry.name !== ".git") folders.push(entry.name);
    } else files.push(entry.name);
  }
  return { files: files.sort(byCodePoint), folders: folders.sort(byCodePoint) };
}

export async function takeSnapshot(
  base: string,
  maxFiles: number = WATCH_MAX_FILES,
): Promise<{ files: Snapshot; truncated: boolean }> {
  const files: Snapshot = new Map();
  const visit = async (dir: string, rel: string): Promise<boolean> => {
    let entries: fs.Dirent[];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    const { files: names, folders } = await sortEntries(dir, entries);
    const kept = names.filter((name) => !name.startsWith(WRITE_TEMP_PREFIX));
    const stats = await Promise.all(
      kept.map((name) => lstat(path.join(dir, name), { bigint: true }).catch(() => null)),
    );
    for (const [index, name] of kept.entries()) {
      const st = stats[index];
      if (!st) continue;
      files.set(rel === "" ? name : `${rel}/${name}`, `${st.mtimeNs}:${st.size}`);
      if (files.size >= maxFiles) return true;
    }
    for (const folder of folders) {
      if (await visit(path.join(dir, folder), rel === "" ? folder : `${rel}/${folder}`))
        return true;
    }
    return false;
  };
  const truncated = await visit(base, "");
  return { files, truncated };
}

export interface Change {
  path: string;
  change: "created" | "modified" | "deleted";
}

export function snapshotChanges(before: Snapshot, after: Snapshot): Change[] {
  const out: Change[] = [];
  for (const [file, stamp] of after) {
    const was = before.get(file);
    if (was === undefined) out.push({ path: file, change: "created" });
    else if (was !== stamp) out.push({ path: file, change: "modified" });
  }
  for (const file of before.keys())
    if (!after.has(file)) out.push({ path: file, change: "deleted" });
  return out.sort((a, b) => byCodePoint(a.path, b.path) || byCodePoint(a.change, b.change));
}
