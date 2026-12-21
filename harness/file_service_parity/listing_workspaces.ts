// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The workspaces of the listing group: one with every ignore form the daemon reads, names that sort
// in every way, links, times and an unreadable folder; one whose names, ignore files and times the
// service host leaves to the daemon; and one past the 50,000 files a walk lists.

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { put, repoWorkspace, type Fixture } from "./workspaces";

const ROOT_IGNORE = [
  "# a comment",
  "",
  "\\#hash.txt",
  "\\!bang.txt",
  "trailing   ",
  "escaped\\ ",
  "*.py[cod]",
  "[Dd]ebug_*",
  "data_[0-9].csv",
  "[!a-c]_odd.txt",
  "**/gen/**",
  "docs/*.md",
  "!docs/readme.md",
  "a+b.txt",
  "a(b).txt",
  "{braces}.txt",
  "a|b.txt",
  "a^b$.txt",
  "q?.txt",
  "/only_root.txt",
  "rooted/dir/",
  "**/deep_ignored",
  "[oops.txt",
  "\\[esc].txt",
  "multi/**/leaf.txt",
].join("\n");

const LISTING_FILES: Record<string, string | Buffer> = {
  ".ignore": ROOT_IGNORE,
  "#hash.txt": "x",
  "!bang.txt": "x",
  trailing: "x",
  "escaped ": "x",
  "a.py": "x",
  "a.pyc": "x",
  "a.pyo": "x",
  "a.pyd": "x",
  Debug_x: "x",
  debug_y: "x",
  Xdebug_z: "x",
  "data_5.csv": "x",
  "data_a.csv": "x",
  "c_odd.txt": "x",
  "d_odd.txt": "x",
  "b_odd.txt": "x",
  "docs/readme.md": "x",
  "docs/other.md": "x",
  "docs/sub/inner.md": "x",
  "gen/x.txt": "x",
  "src/gen/y.txt": "x",
  "a/gen/b/c.txt": "x",
  "gen.txt": "x",
  "a+b.txt": "x",
  "aab.txt": "x",
  "a(b).txt": "x",
  "ab.txt": "x",
  "{braces}.txt": "x",
  "a|b.txt": "x",
  "a^b$.txt": "x",
  "qz.txt": "x",
  "q.txt": "x",
  "qzz.txt": "x",
  "only_root.txt": "x",
  "sub/only_root.txt": "x",
  "rooted/dir/x.txt": "x",
  "rooted/x.txt": "x",
  "other/rooted/dir/x.txt": "x",
  deep_ignored: "x",
  "x/deep_ignored/z.txt": "x",
  "[oops.txt": "x",
  "[esc].txt": "x",
  "multi/a/b/leaf.txt": "x",
  "multi/leaf.txt": "x",
  "multi/keep.txt": "x",
  "docs.txt": "x",
  "docs-notes.txt": "x",
  "src.txt": "x",
  "sub.txt": "x",
  "multi.txt": "x",
  "sub/.gitignore": "*.tmp\n!keep.tmp\n/only_here.txt\ndeep/\nsub_only/**\n",
  "sub/a.tmp": "x",
  "sub/keep.tmp": "x",
  "sub/only_here.txt": "x",
  "sub/x/only_here.txt": "x",
  "sub/x/a.tmp": "x",
  "sub/x/keep.tmp": "x",
  "sub/deep/inner.txt": "x",
  "sub/keep.txt": "x",
  "sub/sub_only/z.txt": "x",
  "sub/sub_only/a/b.txt": "x",
  "crlf/.gitignore": "skip.txt\r\n*.bak\r\n",
  "crlf/skip.txt": "x",
  "crlf/x.bak": "x",
  "crlf/keep.txt": "x",
  "uni/.gitignore":
    "wide\u3000\nnbsp\u00a0\na\u2028b.txt\n\u001cfs.txt\nu\u0308n\u0308i_skip.txt\n\u00fcn\u00ef_skip.txt\nusep\u001f\nfeff\ufeff\n",
  "uni/usep": "x",
  "uni/feff": "x",
  "uni/feff\ufeff": "x",
  "uni/wide": "x",
  "uni/nbsp": "x",
  "uni/a": "x",
  "uni/b.txt": "x",
  "uni/fs.txt": "x",
  "uni/\u00fcn\u00ef_skip.txt": "x",
  "uni/other.txt": "x",
  "vt/.gitignore": "vt1.txt\u000bvt2.txt\u000cvt3.txt\n",
  "vt/vt1.txt": "x",
  "vt/vt2.txt": "x",
  "vt/vt3.txt": "x",
  "vt/vt4.txt": "x",
  "bom/.gitignore": Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from("bomfirst.txt\nbomsecond.txt\n"),
  ]),
  "bom/bomfirst.txt": "x",
  "bom/bomsecond.txt": "x",
  "bom/keep.txt": "x",
  "empty_rules/.gitignore": "",
  "empty_rules/.ignore": "  \n\t\n",
  "empty_rules/x.txt": "x",
  ".DS_Store": "x",
  "Thumbs.db": "x",
  ".svn/x": "x",
  ".hg/x": "x",
  ".jj/x": "x",
  "bower_components/x.js": "x",
  "sub/node_modules/z.js": "x",
  "sub/.DS_Store": "x",
  ".substrate-write-x": "x",
  ".substrate-write-dir/inside.txt": "x",
  "d\u00e9j\u00e0/x.txt": "x",
  "dir with spaces/x.txt": "x",
  "\u65e5\u672c/x.txt": "x",
  "\u{1f600}/y.txt": "x",
  "nl/a\nb.txt": "x",
  "nl/a\rb.txt": "x",
  "nl/a\u2028b.txt": "x",
  "nl/ab.txt": "x",
  "sort/b.txt": "x",
  "sort/Bz.txt": "x",
  "sort/a.txt": "x",
  "sort/Ab.txt": "x",
  "sort/_u.txt": "x",
  "sort/Zed.txt": "x",
  "sort/zeta.txt": "x",
  "sort/ZETA2.txt": "x",
  "sort/alpha/x": "x",
  "sort/Beta/x": "x",
  "sort/\u00dcn\u00ef.txt": "x",
  "sort/\u00e9tude.txt": "x",
  "sort/\u00c9tude2.txt": "x",
  "sort/\u00df1.txt": "x",
  "sort/\u1e9e2.txt": "x",
  "sort/\u01301.txt": "x",
  "sort/i1.txt": "x",
  "sort/I2.txt": "x",
  "sort/\u03c31.txt": "x",
  "sort/\u03c22.txt": "x",
  "sort/\u03a33.txt": "x",
  "sort/\u{1f600}.txt": "x",
  "sort/\u65e5\u672c.txt": "x",
  "sort/\uff46.txt": "x",
  "sort/\ufb01.txt": "x",
  "sort/\ue000.txt": "x",
  "sort/\uffee.txt": "x",
  "isdir/.gitignore/x": "x",
  "isdir/keep.txt": "x",
  "times/zero.txt": "x",
  "times/one.txt": "x",
  "times/whole.txt": "x",
  "times/frac.txt": "x",
  "times/frac2.txt": "x",
  "empty/.keep": "x",
};

export function listingWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  const { ws } = fixture;
  put(ws, LISTING_FILES);
  for (let n = 0; n < 600; n++) put(ws, { [`big/file-${String(n).padStart(3, "0")}.txt`]: "x" });
  symlinkSync("src", join(ws, "link_dir"));
  symlinkSync("README.md", join(ws, "link_file"));
  symlinkSync(join(ws, "README.md"), join(ws, "link_abs"));
  symlinkSync("nowhere", join(ws, "link_broken"));
  symlinkSync("../README.md", join(ws, "sub", "link_up"));
  spawnSync("mkfifo", [join(ws, "fifo_pipe")], { stdio: "ignore" });
  for (const [name, seconds] of [
    ["zero", 0],
    ["one", 1],
    ["whole", 1_700_000_000],
    ["frac", 1_700_000_000.123456],
    ["frac2", 1_700_000_000.1],
  ] as const)
    fs.utimesSync(join(ws, "times", `${name}.txt`), seconds, seconds);
  mkdirSync(join(ws, "locked"));
  writeFileSync(join(ws, "locked", "x"), "x");
  fs.chmodSync(join(ws, "locked"), 0);
  return fixture;
}

export const unlockListing = (fixture: Fixture): void => {
  fs.chmodSync(join(fixture.ws, "locked"), 0o700);
};

export function oddWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  put(fixture.ws, {
    "oddrules/.gitignore": "[a-c-e]x.txt\n[z-a]y.txt\n",
    "oddrules/bx.txt": "x",
    "oddrules/ex.txt": "x",
    "oddrules/-x.txt": "x",
    "oddrules/y.txt": "x",
    "badutf/.gitignore": Buffer.from([0x61, 0xff, 0x0a]),
    "badutf/a.txt": "x",
    "epoch/tiny.txt": "x",
    "zero/zero.txt": "x",
    "exotic/\ua7ce.txt": "x",
    "exotic/plain.txt": "x",
    "fffd/bad\ufffdname.txt": "x",
  });
  fs.utimesSync(join(fixture.ws, "epoch", "tiny.txt"), 0.0001, 0.0001);
  fs.utimesSync(join(fixture.ws, "zero", "zero.txt"), 0, 0);
  return fixture;
}

export function capWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const outside = join(base, "outside");
  mkdirSync(join(ws, "f512"), { recursive: true });
  mkdirSync(join(ws, "f513"));
  mkdirSync(join(ws, "many"));
  mkdirSync(outside);
  writeFileSync(join(ws, "a.txt"), "x");
  for (let n = 1; n <= 512; n++)
    writeFileSync(join(ws, "f512", `xx${String(n).padStart(3, "0")}.txt`), "");
  for (let n = 1; n <= 513; n++)
    writeFileSync(join(ws, "f513", `yy${String(n).padStart(3, "0")}.txt`), "");
  for (let n = 0; n <= 50_000; n++)
    writeFileSync(join(ws, "many", `f${String(n).padStart(5, "0")}`), "");
  return { ws, outside };
}
