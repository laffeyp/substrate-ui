// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The requests of the diff group: the whole workspace, one file's hunks by every form of path, and
// the paths the daemon refuses or faults on, such as a deleted file whose base is not UTF-8.

import { CASE_SESSION, type ReadCase } from "./read_cases";

const DIFF_SESSION = `/api/session/${CASE_SESSION}/diff`;
export const diffCase = (
  query: string,
  name = query,
  kind: ReadCase["kind"] = "serves",
): ReadCase => ({
  name: `diff ${name}`,
  target: `${DIFF_SESSION}${query}`,
  kind,
});
export const pathQuery = (rel: string): string =>
  `?path=${encodeURIComponent(rel).replaceAll("%2F", "/")}`;
export const pathCases = (rels: readonly string[]): ReadCase[] =>
  rels.map((rel) => diffCase(pathQuery(rel), rel));

const DIFF_PATHS = [
  "src/app.py",
  "README.md",
  "src/keep.py",
  "latin.txt",
  "utf16.txt",
  "bom.txt",
  "bom_first.txt",
  "crlf.txt",
  "crlf_latin.txt",
  "crlf16.txt",
  "data/pic.bin",
  "data/gone.bin",
  "old_name.txt",
  "new_name.txt",
  "staged_old.txt",
  "staged_new.txt",
  "é.txt",
  "a b.txt",
  'quo"te.txt',
  "tab\tname.txt",
  "big_lines.txt",
  "line_seps.txt",
  "cr.txt",
  "ctl.txt",
  "dash.txt",
  "mode.sh",
  "empty.txt",
  "nonl.txt",
  "fresh.txt",
  "fresh_dir/deep/x.txt",
  "fresh_dir",
  "日本.txt",
  "fresh_latin.txt",
  "fresh.bin",
  "fresh_utf16.txt",
  "fresh_bom.txt",
  "debug.log",
  "build/out.js",
  "ignored_latin.log",
  "staged_new_file.txt",
  "link_file",
  "link_file/..",
  "nope.txt",
  "src",
  "src/",
  "data",
  "./src/app.py",
  "src//app.py",
  "src/../README.md",
  "src/./app.py",
  "README.md/",
];

export function repoDiffCases(): ReadCase[] {
  const refused = [
    "..",
    "../outside",
    "/etc/passwd",
    "a%00b",
    "link_out/secret.txt",
    "link_out",
    "src/../..",
  ];
  return [
    diffCase("", "the whole workspace"),
    ...pathCases(DIFF_PATHS),
    diffCase("?path=%C3%A9.txt", "?path=%C3%A9.txt (percent-encoded)"),
    diffCase("?path=a+b.txt", "?path=a+b.txt (a plus is a space)"),
    diffCase("?path=src/app.py&path=README.md", "the first path wins"),
    diffCase("?path=", "a blank path reads the whole workspace"),
    diffCase("?PATH=src/app.py", "a name in capitals reads the whole workspace"),
    diffCase("?x=1", "a query it ignores"),
    diffCase("?path=src/app.py&x=1", "a path and another name"),
    ...refused.map((rel) =>
      diffCase(rel.includes("%") ? `?path=${rel}` : pathQuery(rel), rel, "refuses"),
    ),
    diffCase("?path=latin_gone.txt", "a deleted file whose base is not UTF-8", "faults"),
    diffCase("?path=.", "the workspace itself, whose diff holds that file's", "faults"),
  ];
}

export function shapeCases(): ReadCase[] {
  return [
    diffCase("", "the whole workspace"),
    diffCase("?path=a.txt"),
    diffCase("?path=sub/b.txt"),
    diffCase("?path=inner/c.txt"),
    diffCase("?path=nope.txt"),
    diffCase("?path=..", "..", "refuses"),
  ];
}

export function repositoriesCases(): ReadCase[] {
  return [
    diffCase("", "the whole workspace"),
    ...pathCases([
      "proj/x.py",
      "proj/y.py",
      "proj/keep.py",
      "proj",
      "proj/",
      "other/inner/z.py",
      "d1/d2/d3/repo4/f.txt",
      "d1/d2/d3/x/repo5/g.txt",
      "node_modules/r/s.txt",
      ".hidden/r/s.txt",
      "dist/r/s.txt",
      "proj/vendor/lib/v.py",
      "bogus/x.txt",
      "loose.txt",
      "café/p/u.txt",
      "link_proj/x.py",
      "nope/x.py",
      "proj/../proj/x.py",
      "a/z/q.txt",
      "a-b/r.txt",
    ]),
    diffCase("?path=..", "..", "refuses"),
    diffCase(
      pathQuery("proj/../loose.txt"),
      "proj/../loose.txt (outside its repository)",
      "refuses",
    ),
  ];
}

export const OUTER_PATHS = [
  ".",
  "a.txt",
  "top.txt",
  "pkg/a.py",
  "pkg/new.py",
  "vendor/lib/v.py",
  "vendor/lib",
  "vendor",
  "other/b.py",
];
export const SUB_PATHS = ["a.py", "new.py", "../top.txt", "../other/b.py", "nope.py", "."];
