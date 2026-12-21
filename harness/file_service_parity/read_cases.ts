// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The requests of the read group for /file, /lines and /bytes, the files they read, and who answers
// each: `serves` is the service host's, `under` a listing of one folder, `refuses` the daemon's 400
// or 404, `delegates` what the daemon reads and the service host does not, `faults` the
// daemon's 500.

import * as fs from "node:fs";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { BOM, CHANGED_FILE, rows, utf16 } from "./workspaces";

export const READ_EXTRAS: Record<string, string | Buffer> = {
  "bom.txt": Buffer.concat([BOM, Buffer.from("bom text é\n")]),
  "bom_bad.txt": Buffer.concat([BOM, Buffer.from([0x61, 0xe3, 0x81, 0x0a, 0x62, 0xff, 0x0a])]),
  "crlf.txt": "a\r\nb\r\nc\r\n",
  "mixed.txt": "a\r\nb\nc\n",
  "empty.txt": "",
  "no_break.txt": "one line",
  "odd name é 日本 😀.txt":
    'quote " backslash \\ tab \t ctl \u0001 \u001f del \u007f ls   solidus / end\n',
  "日本.txt": "日本\n",
  "a b.txt": "space\n",
  "le16.txt": utf16("hi\nthere\r\nlast", false),
  "be16.txt": utf16("hi\nthere\r\nlast", true),
  "be16_pair.txt": utf16("a😀b\nc", true),
  "odd16.txt": Buffer.concat([utf16("ab", false), Buffer.from([0x63])]),
  "lone16.txt": Buffer.from([0xff, 0xfe, 0x3d, 0xd8, 0x0a, 0x00]),
  "lone16_text.txt": Buffer.from([0xff, 0xfe, 0x61, 0x00, 0x3d, 0xd8, 0x61, 0x00, 0x0a, 0x00]),
  "nul_late.txt": `${"a".repeat(9000)}\u0000z\n`,
  "bad_late.txt": Buffer.concat([Buffer.from("a".repeat(9000)), Buffer.from([0xff, 0x0a])]),
  "rows.txt": rows(200_000),
  "rows16.txt": utf16(rows(120_000), false),
  "straddle.txt": `${"a".repeat((1 << 20) - 1)}é\ntail\n`,
  "bad_after_block.txt": Buffer.concat([
    Buffer.from("a\n".repeat(600_000)),
    Buffer.from([0xff, 0x0a]),
  ]),
  "long_cjk.txt": `${"日".repeat(30_000)}\nshort\n`,
  "long_exact.txt": `${"b".repeat(65_536)}\nnext\n`,
  "long_one_over.txt": `${"b".repeat(65_537)}\nnext\n`,
  "long_pair16.txt": utf16(`${"a".repeat(32_767)}😀tail\nshort`, false),
  "long_wide16.txt": utf16(`${"é".repeat(40_000)}\nshort\n`, true),
  "whole_mtime.txt": "a file with a whole-second modified time\n",
  "frac_mtime.txt": "a file with a fractional modified time\n",
  "src/deeper/z.txt": "z\n",
  "long.txt": `${"a".repeat(70_000)}\nshort\n`,
  "big.bin": Buffer.from(Array.from({ length: 256 * 1200 }, (_, i) => i % 256)),
};

export function readLinks(ws: string, outside: string): void {
  symlinkSync("README.md", join(ws, "link_file"));
  symlinkSync("src", join(ws, "link_dir"));
  symlinkSync(join(ws, "README.md"), join(ws, "link_abs"));
  symlinkSync(join(outside, "secret.txt"), join(ws, "link_secret"));
  symlinkSync("nowhere", join(ws, "link_broken"));
  symlinkSync("link_loop", join(ws, "link_loop"));
  fs.utimesSync(join(ws, "whole_mtime.txt"), 1_700_000_000, 1_700_000_000);
  fs.utimesSync(join(ws, "frac_mtime.txt"), 1_700_000_000.123456, 1_700_000_000.123456);
}

export interface ReadCase {
  name: string;
  target: string;
  kind: "serves" | "under" | "refuses" | "delegates" | "faults";
  method?: "POST";
  body?: string;
}
export const CASE_SESSION = "{sid}";

export function readCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  return [...fileCases(make("file")), ...lineCases(make("lines")), ...byteCases(make("bytes"))];
}

export type Make = (query: string, name?: string, kind?: ReadCase["kind"]) => ReadCase;

function fileCases(f: Make): ReadCase[] {
  const ok = [
    "README.md",
    "latin.txt",
    "utf16.txt",
    "src/deep/nested/util.py",
    CHANGED_FILE,
    "debug.log",
    "bom.txt",
    "bom_bad.txt",
    "crlf.txt",
    "mixed.txt",
    "empty.txt",
    "no_break.txt",
    "le16.txt",
    "be16.txt",
    "be16_pair.txt",
    "odd16.txt",
    "lone16.txt",
    "lone16_text.txt",
    "nul_late.txt",
    "bad_late.txt",
    "whole_mtime.txt",
    "frac_mtime.txt",
    "rows.txt",
    "long_cjk.txt",
    "link_file",
    "link_abs",
    "link_dir/app.py",
    "link_dir/../README.md",
    "link_out/../ws/README.md",
    "./README.md",
    "src//app.py",
    "src/../README.md",
    "README.md/",
    "src/./app.py",
    "日本.txt",
    "a b.txt",
    "odd name é 日本 😀.txt",
  ];
  return [
    ...ok.map((rel) => f(`?path=${encodeURIComponent(rel).replaceAll("%2F", "/")}`, rel)),
    f("?path=%E6%97%A5%E6%9C%AC.txt", "percent-encoded"),
    f("?path=a+b.txt", "plus is a space"),
    f("?path=README.md&path=src/app.py", "the first path wins"),
    f("?path=data/pic.bin", "binary"),
    f("?path=data/pic.bin&as=latin-1", "binary as latin-1"),
    f("?path=README.md&as=latin-1", "text as latin-1"),
    f("?path=README.md&as=", "as is blank"),
    f("?path=README.md&as=utf-8", "as is another value"),
    f("?path=nope.txt", "nope", "refuses"),
    f("?path=src", "a folder", "refuses"),
    f("", "no path", "refuses"),
    f("?path=", "a blank path", "refuses"),
    f("?PATH=README.md", "a name in capitals", "refuses"),
    f("?path=../outside/secret.txt", "outside", "refuses"),
    f("?path=link_out/secret.txt", "through a link out", "refuses"),
    f("?path=link_secret", "a link to a file outside", "refuses"),
    f("?path=/etc/passwd", "absolute", "refuses"),
    f("?path=a%00b", "a NUL", "refuses"),
    f("?path=link_broken", "a broken link", "refuses"),
    f("?path=link_loop", "a link to itself", "refuses"),
    f("?path=README.md/x", "a file as a folder", "refuses"),
    f("?path=..", "the parent", "refuses"),
    f("?path=.", "the folder itself", "refuses"),
  ];
}

function lineCases(l: Make): ReadCase[] {
  const pages = [
    "big_lines.txt&from=2&count=3",
    "big_lines.txt&count=5000",
    "big_lines.txt&from=9999",
    "big_lines.txt&from=1500&count=50",
    "big_lines.txt&from=1024&count=2",
    "big_lines.txt&from=2500&count=3",
    "big_lines.txt&from=2501",
    "big_lines.txt&count=0",
    "big_lines.txt&from=%2B3&count=%2B2",
    "big_lines.txt&from=007&count=2",
    "latin.txt",
    "utf16.txt",
    "data/pic.bin&count=1",
    "long.txt",
    "bom.txt",
    "bom_bad.txt",
    "crlf.txt",
    "mixed.txt",
    "empty.txt",
    "no_break.txt",
    "le16.txt",
    "be16.txt",
    "be16_pair.txt",
    "odd16.txt",
    "lone16.txt",
    "lone16_text.txt",
    "nul_late.txt",
    "bad_late.txt",
    "straddle.txt",
    "bad_after_block.txt&from=599998&count=5",
    "rows.txt&from=150000&count=3",
    "rows.txt&from=199999&count=5",
    "rows.txt&from=1023&count=3",
    "rows.txt&from=2047&count=2",
    "rows16.txt&from=100000&count=3",
    "rows16.txt&from=119999&count=5",
    "rows16.txt&from=1024&count=2",
    "long_cjk.txt",
    "long_exact.txt",
    "long_one_over.txt",
    "long_pair16.txt",
    "long_wide16.txt",
    "link_file",
    "link_dir/app.py",
    "src/../big_lines.txt&from=5&count=2",
  ];
  return [
    ...pages.map((query) => l(`?path=${query}`, query)),
    l(
      "?path=big_lines.txt&from=99999999999999999999&count=2",
      "from past a safe integer",
      "delegates",
    ),
    l("?path=big_lines.txt&count=99999999999999999999", "count past a safe integer", "delegates"),
    l("?path=big_lines.txt&from=-1", "from -1", "refuses"),
    l("?path=big_lines.txt&count=-1", "count -1", "refuses"),
    l("?path=big_lines.txt&from=x", "from x", "refuses"),
    l("?path=big_lines.txt&count=1.5", "count 1.5", "refuses"),
    l("?path=big_lines.txt&from=%201", "from with a space", "delegates"),
    l("?path=big_lines.txt&from=1_0", "from with an underscore", "delegates"),
    l("?path=nope.txt", "nope", "refuses"),
    l("?path=src", "a folder", "refuses"),
    l("", "no path", "refuses"),
    l("?path=../outside/secret.txt", "outside", "refuses"),
    l("?path=link_loop", "a link to itself", "refuses"),
  ];
}

function byteCases(b: Make): ReadCase[] {
  return [
    b("?path=data/pic.bin&offset=2&length=4"),
    b("?path=data/pic.bin&offset=0&length=0"),
    b("?path=data/pic.bin&offset=250&length=99"),
    b("?path=data/pic.bin&offset=999&length=5"),
    b("?path=README.md", "README.md whole"),
    b("?path=big.bin&offset=100&length=99999999"),
    b("?path=big.bin&offset=262144&length=262144"),
    b("?path=big.bin&offset=307100&length=262144"),
    b("?path=utf16.txt&length=3"),
    b("?path=le16.txt&offset=%2B1&length=2"),
    b("?path=README.md&offset=007&length=003"),
    b(
      "?path=README.md&offset=99999999999999999999&length=5",
      "offset past a safe integer",
      "delegates",
    ),
    b("?path=README.md&length=99999999999999999999", "length past a safe integer", "delegates"),
    b("?path=link_file&length=8"),
    b("?path=rows.txt&offset=1000000&length=100"),
    b("?path=README.md&offset=-1", "offset -1", "refuses"),
    b("?path=README.md&length=-1", "length -1", "refuses"),
    b("?path=README.md&offset=x", "offset x", "refuses"),
    b("?path=README.md&length=2.5", "length 2.5", "refuses"),
    b("?path=nope", "nope", "refuses"),
    b("", "no path", "refuses"),
    b("?path=src", "a folder", "refuses"),
    b("?path=../outside/secret.txt", "outside", "refuses"),
    b("?path=link_secret", "a link out", "refuses"),
  ];
}
