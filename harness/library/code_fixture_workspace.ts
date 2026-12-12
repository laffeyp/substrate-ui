// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { cpSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scratchDir } from "./scratch_folders";

const FIX = join(__dirname, "..", "fixtures", "code");
export const FIXTURES = readdirSync(FIX).filter(
  (f) => !f.startsWith("README") && !f.startsWith(".") && statSync(join(FIX, f)).isFile(),
);

/** A workspace: the fixtures under `<tag>/a/b/c`, `<tag>/d/e`, `<tag>/f/g/h/i`, and two long files.
 */
export function bigWorkspace(tag: string): { root: string; files: string[] } {
  const root = scratchDir(`multipane-${tag}-`);
  const dirs = [`${tag}/a/b/c`, `${tag}/d/e`, `${tag}/f/g/h/i`];
  const files: string[] = [];
  FIXTURES.forEach((f, i) => {
    const rel = `${dirs[i % dirs.length]}/${f}`;
    mkdirSync(join(root, rel, ".."), { recursive: true });
    cpSync(join(FIX, f), join(root, rel));
    files.push(rel);
  });
  const all = FIXTURES.map((f) => readFileSync(join(FIX, f), "utf8")).join("\n");
  for (const name of [`${tag}/long_one.txt`, `${tag}/d/long_two.txt`]) {
    writeFileSync(join(root, name), [all, all, all].join("\n"));
    files.push(name);
  }
  return { root, files: files.sort() };
}

export const lineCount = (root: string, rel: string) =>
  readFileSync(join(root, rel), "utf8").split("\n").length;
