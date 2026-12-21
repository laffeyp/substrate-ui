// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The workspace most cases start from, a git repository with ignored files and a link that leaves
// it, and what the other workspaces are written with: files by path, a byte-order mark, UTF-16
// text, rows.

import { spawnSync } from "node:child_process";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const COMMITTED: Record<string, string | Buffer> = {
  ".gitignore": "*.log\nbuild/\nnode_modules/\n/link_out\n",
  "README.md": "# Fixture\nfind the needle here\n",
  "latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]),
  "utf16.txt": Buffer.from("﻿hi\n", "utf16le"),
  "data/pic.bin": Buffer.concat([
    Buffer.from([0, 1, 2, 255]),
    Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
  ]),
  "src/deep/nested/util.py": "NEEDLE = 1\nneedles = 2\nOTHER = 3\n",
  "big_lines.txt": Array.from({ length: 2500 }, (_, i) => `line ${i + 1}\n`).join(""),
  "src/app.py": "def main():\n    return 2\n",
};
const IGNORED: Record<string, string> = {
  "debug.log": "needle in an ignored log\n",
  "build/out.js": "needle in an ignored folder\n",
  "node_modules/pkg/index.js": "needle in a skipped folder\n",
};
export const CHANGED_FILE = "src/app.py";

export function put(root: string, files: Record<string, string | Buffer>): void {
  for (const [rel, data] of Object.entries(files)) {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), data);
  }
}

export interface Fixture {
  ws: string;
  outside: string;
}
export function repoWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const outside = join(base, "outside");
  mkdirSync(ws, { recursive: true });
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, "secret.txt"), "outside the workspace\n");
  spawnSync("git", ["-C", ws, "init", "-q", "-b", "main"], { stdio: "ignore" });
  put(ws, { ...COMMITTED, ...IGNORED });
  symlinkSync(outside, join(ws, "link_out"));
  return { ws, outside };
}

export const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
export const utf16 = (text: string, bigEndian: boolean, mark = true): Buffer => {
  const le = Buffer.from(text, "utf16le");
  const body = bigEndian ? Buffer.from(le).swap16() : le;
  return mark ? Buffer.concat([Buffer.from(bigEndian ? [0xfe, 0xff] : [0xff, 0xfe]), body]) : body;
};
export const rows = (count: number): string =>
  Array.from({ length: count }, (_, i) => `row ${i}\n`).join("");
