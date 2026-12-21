// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The repositories of the diff group, made with git: one with every kind of change and encoding;
// one with no commit; a plain folder; a `.git` that is no repository; a folder that holds
// repositories at each depth the scan reaches and past it; one inside another, or reached through a
// link; one whose paths git does not quote; a file written in the second its index was; and one of
// 2,200 changes.

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { mkdirSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BOM, put, utf16, type Fixture } from "./workspaces";

const GIT_IDENTITY = [
  "-c",
  "user.email=fixture@example.invalid",
  "-c",
  "user.name=fixture",
  "-c",
  "commit.gpgsign=false",
];

function git(cwd: string, ...args: string[]): void {
  const done = spawnSync("git", ["-C", cwd, ...GIT_IDENTITY, ...args], { encoding: "utf8" });
  if (done.status !== 0) throw new Error(`git ${args.join(" ")} in ${cwd}: ${done.stderr}`);
}
const commitAll = (cwd: string): void => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", "base");
};

function repository(
  ws: string,
  files: Record<string, string | Buffer>,
  changes: Record<string, string | Buffer> = {},
): void {
  mkdirSync(ws, { recursive: true });
  git(ws, "init", "-q", "-b", "main");
  put(ws, files);
  commitAll(ws);
  put(ws, changes);
}

const LATIN = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]);
const PIC = Buffer.concat([
  Buffer.from([0, 1, 2, 255]),
  Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
]);
const numbered = (marks: Record<number, string> = {}): string =>
  Array.from({ length: 2500 }, (_, i) => `${marks[i + 1] ?? `line ${i + 1}`}\n`).join("");

const DIFF_COMMITTED: Record<string, string | Buffer> = {
  ".gitignore": "*.log\nbuild/\n",
  "README.md": "# Fixture\nfind the needle here\n",
  "src/app.py": "def main():\n    return 1\n",
  "src/keep.py": "unchanged\n",
  "latin.txt": LATIN,
  "latin_gone.txt": LATIN,
  "utf16.txt": utf16("hi\n", false),
  "bom.txt": Buffer.concat([BOM, Buffer.from("one\ntwo\n")]),
  "bom_first.txt": Buffer.concat([BOM, Buffer.from("one\ntwo\n")]),
  "crlf.txt": "a\r\nb\r\nc\r\n",
  "crlf_latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0x78, 0x0d, 0x0a]),
  "crlf16.txt": utf16("hi\r\nx\r\n", false),
  "data/pic.bin": PIC,
  "data/gone.bin": PIC,
  "old_name.txt": "rename me\nsecond line\nthird line\n",
  "staged_old.txt": "stage a rename\nsecond line\nthird line\n",
  "é.txt": "é\n",
  "a b.txt": "space\n",
  'quo"te.txt': "q\n",
  "tab\tname.txt": "t\n",
  "big_lines.txt": numbered(),
  "line_seps.txt": "a\n",
  "cr.txt": "x\n",
  "ctl.txt": "p\n",
  "dash.txt": "-- a\nkeep\n++ b\n",
  "mode.sh": "#!/bin/sh\n",
  "empty.txt": "",
  "nonl.txt": "a",
};

function diffChanges({ ws, outside }: Fixture): void {
  put(ws, {
    "src/app.py": "def main():\n    return 2\n",
    "latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x21, 0x0a]),
    "utf16.txt": utf16("hi\nthere\n", false),
    "bom.txt": Buffer.concat([BOM, Buffer.from("one\nTWO\n")]),
    "bom_first.txt": Buffer.concat([BOM, Buffer.from("ONE\ntwo\n")]),
    "crlf.txt": "a\r\nB\r\nc\r\n",
    "crlf_latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0x79, 0x0d, 0x0a]),
    "crlf16.txt": utf16("hi\r\ny\r\n", false),
    "data/pic.bin": Buffer.concat([PIC, Buffer.from([7])]),
    "é.txt": "é!\n",
    "a b.txt": "space!\n",
    'quo"te.txt': "q!\n",
    "tab\tname.txt": "t!\n",
    "big_lines.txt": numbered({ 1: "first", 1500: "middle", 2500: "last" }),
    "line_seps.txt": "a b\n",
    "cr.txt": "x\ry\n",
    "ctl.txt": "p\v\f\x1c\x1d\x1e\u0085q\n",
    "dash.txt": "-- A\nkeep\n++ B\n",
    "empty.txt": "x\n",
    "nonl.txt": "b",
    "fresh.txt": "new\n",
    "fresh_dir/deep/x.txt": "x\n",
    "日本.txt": "j\n",
    "fresh_latin.txt": LATIN,
    "fresh.bin": Buffer.from([0, 1, 2]),
    "fresh_utf16.txt": utf16("w\n", false),
    "fresh_bom.txt": Buffer.concat([BOM, Buffer.from("b\n")]),
    "debug.log": "ignored\n",
    "build/out.js": "ignored\n",
    "ignored_latin.log": LATIN,
    "staged_new_file.txt": "one\n",
  });
  for (const gone of ["README.md", "latin_gone.txt", "data/gone.bin"]) unlinkSync(join(ws, gone));
  renameSync(join(ws, "old_name.txt"), join(ws, "new_name.txt"));
  git(ws, "mv", "staged_old.txt", "staged_new.txt");
  fs.chmodSync(join(ws, "mode.sh"), 0o755);
  git(ws, "add", "staged_new_file.txt");
  writeFileSync(join(ws, "staged_new_file.txt"), "one\ntwo\n");
  symlinkSync("src/app.py", join(ws, "link_file"));
  symlinkSync(outside, join(ws, "link_out"));
}

export function diffRepoWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const outside = join(base, "outside");
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, "secret.txt"), "outside the workspace\n");
  repository(ws, DIFF_COMMITTED);
  const fixture = { ws, outside };
  diffChanges(fixture);
  return fixture;
}

export function shapesWorkspaces(
  base: string,
): Record<"uncommitted" | "plain" | "broken", Fixture> {
  const uncommitted = join(base, "uncommitted");
  mkdirSync(uncommitted, { recursive: true });
  git(uncommitted, "init", "-q", "-b", "main");
  put(uncommitted, { "a.txt": "a\n", "sub/b.txt": "b\n" });
  const plain = join(base, "plain");
  put(plain, { "a.txt": "a\n", "sub/b.txt": "b\n" });
  const broken = join(base, "broken");
  put(broken, { "a.txt": "a\n" });
  mkdirSync(join(broken, ".git"), { recursive: true });
  mkdirSync(join(broken, "inner", ".git"), { recursive: true });
  put(broken, { "inner/c.txt": "c\n" });
  return {
    uncommitted: { ws: uncommitted, outside: base },
    plain: { ws: plain, outside: base },
    broken: { ws: broken, outside: base },
  };
}

export function repositoriesWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  put(ws, { "loose.txt": "loose\n" });
  repository(
    join(ws, "proj"),
    { "x.py": "one\ntwo\n", "keep.py": "k\n" },
    { "x.py": "one\nTWO\n", "y.py": "new\n" },
  );
  repository(join(ws, "other", "inner"), { "z.py": "z1\n" }, { "z.py": "z2\n" });
  repository(join(ws, "d1", "d2", "d3", "repo4"), { "f.txt": "f\n" }, { "f.txt": "F\n" });
  repository(join(ws, "d1", "d2", "d3", "x", "repo5"), { "g.txt": "g\n" }, { "g.txt": "G\n" });
  for (const skipped of ["node_modules/r", ".hidden/r", "dist/r"])
    repository(join(ws, skipped), { "s.txt": "s\n" }, { "s.txt": "S\n" });
  repository(join(ws, "café", "p"), { "u.txt": "u\n" }, { "u.txt": "U\n" });
  repository(join(ws, "a", "z"), { "q.txt": "q\n" }, { "q.txt": "Q\n" });
  repository(join(ws, "a-b"), { "r.txt": "r\n" }, { "r.txt": "R\n" });
  repository(join(ws, "proj", "vendor", "lib"), { "v.py": "v\n" }, { "v.py": "V\n" });
  mkdirSync(join(ws, "bogus", ".git"), { recursive: true });
  put(ws, { "bogus/x.txt": "x\n" });
  symlinkSync(join(ws, "proj"), join(ws, "link_proj"));
  return { ws, outside: base };
}

export function innerWorkspaces(base: string): { outer: Fixture; sub: Fixture; linked: Fixture } {
  const outer = join(base, "outer");
  repository(
    outer,
    { "a.txt": "a\n", "pkg/a.py": "a1\n", "other/b.py": "b1\n", "top.txt": "t1\n" },
    { "pkg/a.py": "a2\n", "other/b.py": "b2\n", "top.txt": "t2\n", "pkg/new.py": "n\n" },
  );
  repository(join(outer, "vendor", "lib"), { "v.py": "v\n" }, { "v.py": "V\n" });
  const link = join(base, "link");
  symlinkSync(outer, link);
  return {
    outer: { ws: outer, outside: base },
    sub: { ws: join(outer, "pkg"), outside: base },
    linked: { ws: link, outside: base },
  };
}

export function quotepathWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const names = ["é.txt", "a b.txt", "n\u0085l.txt", "plain.txt", "tab\tname.txt"];
  mkdirSync(ws, { recursive: true });
  git(ws, "init", "-q", "-b", "main");
  git(ws, "config", "core.quotepath", "false");
  for (const name of names) put(ws, { [name]: "1\n" });
  commitAll(ws);
  for (const name of names) put(ws, { [name]: "2\n" });
  return { ws, outside: base };
}

export function racyWorkspace(base: string): Fixture {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const ws = join(base, `try${attempt}`);
    const ref = join(base, `ref${attempt}`);
    mkdirSync(ws, { recursive: true });
    git(ws, "init", "-q", "-b", "main");
    writeFileSync(join(ws, "r.txt"), "aaaa\n");
    git(ws, "add", "-A");
    spawnSync("cp", ["-p", join(ws, "r.txt"), ref]);
    git(ws, "commit", "-q", "-m", "base");
    writeFileSync(join(ws, "r.txt"), "bbbb\n");
    spawnSync("touch", ["-r", ref, join(ws, "r.txt")]);
    const sameSecond =
      Math.floor(fs.statSync(join(ws, ".git", "index")).mtimeMs / 1000) ===
      Math.floor(fs.statSync(join(ws, "r.txt")).mtimeMs / 1000);
    if (sameSecond) return { ws, outside: base };
  }
  throw new Error("the harness could not make a file and an index share a second");
}

export function bulkWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const committed: Record<string, string> = {};
  for (let n = 0; n < 300; n += 1) committed[`bulk/f${String(n).padStart(4, "0")}.txt`] = `${n}\n`;
  const changed: Record<string, string> = {};
  for (let n = 0; n < 200; n += 1)
    changed[`bulk/f${String(n).padStart(4, "0")}.txt`] = `${n} changed\n`;
  for (let n = 0; n < 2000; n += 1) changed[`fresh/g${String(n).padStart(4, "0")}.txt`] = "new\n";
  repository(ws, committed, changed);
  return { ws, outside: base };
}
