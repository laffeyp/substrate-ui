// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The requests of the search group for /search/replace: all matches, a file's or one, every form of
// a replacement, and the paths, flags and types the daemon refuses or reads alone.

import type { ReadCase } from "./read_cases";
import { rpost } from "./search_cases";

export function replaceCases(): ReadCase[] {
  const one = { q: "needle", replace: "HAY", path: "src/deep/nested/util.py", line: 2, index: 0 };
  const buffered = {
    q: "OTHER",
    replace: "X",
    buffers: { "src/deep/nested/util.py": "OTHER = 9\n" },
  };
  return [
    rpost({ q: "needle", replace: "HAY" }),
    rpost({ q: "needle", replace: "HAY", path: "README.md" }),
    rpost(one),
    rpost({ q: "ne(e)dle", regex: true, case: true, replace: "[$1]" }),
    rpost(buffered),
    rpost({ q: "x", replace: "y", path: "nope.txt" }),
    rpost("null", "null"),
    rpost({}),
    rpost({ q: "needle", replace: "HAY", index: 0 }, "index with no path"),
    rpost({ q: "needle", replace: "HAY", index: 1, line: 1, path: "notes/words.txt" }),
    rpost({ q: "needle", replace: "HAY", index: 2, path: "notes/words.txt" }),
    rpost({ q: "needle", replace: "HAY", line: 2 }, "line with no path"),
    rpost({ q: "needle", replace: "HAY", line: 0 }),
    rpost({ q: "needle", replace: "HAY", line: -1 }),
    rpost({ q: "needle", replace: "HAY", index: -1, path: "notes/words.txt" }),
    rpost(
      { q: "needle", replace: "HAY", line: "2", path: "notes/crlf.txt" },
      "a string line is none",
    ),
    rpost(
      '{"q":"needle","replace":"HAY","line":2.0,"path":"notes/crlf.txt"}',
      "a float line is none",
    ),
    rpost(
      '{"q":"needle","replace":"HAY","line":2e0,"path":"notes/crlf.txt"}',
      "an exponent line is none",
    ),
    rpost({ q: "needle", replace: "HAY", index: null, path: "README.md" }, "index null"),
    rpost({ q: "needle", replace: "HAY", path: "" }, "an empty path"),
    rpost({ q: "needle", replace: "HAY", path: null }, "path null"),
    rpost({ q: "needle", replace: "HAY", path: "README.md/" }, "a trailing slash"),
    rpost({ q: "needle", replace: "HAY", path: "./README.md" }, "a dot segment"),
    rpost({ q: "needle", replace: "HAY", path: "src//deep/nested/util.py" }, "a double slash"),
    rpost({ q: "needle", replace: "HAY", path: "src/../README.md" }, "a dot-dot segment"),
    rpost({ q: "needle", replace: "HAY", path: "link_file" }, "a link to a file"),
    rpost({ q: "needle", replace: "HAY", path: "src" }, "a folder"),
    rpost(
      { q: "needle", replace: "HAY", path: "new.txt", buffers: { "new.txt": "needle\n" } },
      "a buffer for a file that is not on disk",
    ),
    rpost(
      { q: "needle", replace: "HAY", buffers: { "README.md": "needle\n", "nope.txt": "needle\n" } },
      "buffers, one for a file the walk does not reach",
    ),
    rpost({ q: "needle", replace: "HAY", include: "*.md" }),
    rpost({ q: "needle", replace: "HAY", exclude: "notes,names" }),
    rpost({ q: "needle", replace: "Needle", case: true, word: true }),
    rpost({ q: "needle", replace: "", exclude: "notes" }, "an empty replacement"),
    rpost(
      { q: "needle", replace: "$1 $& $$ \\n \\t \\\\ \\x" },
      "a literal search keeps `$` and a backslash",
    ),
    rpost(
      {
        q: "(ne)(e)dle",
        regex: true,
        replace: "$2$1 $& $$ $0 $3 $10 $<n> $<x \\n\\t\\\\\\x",
        path: "README.md",
      },
      "every form of a regex replacement",
    ),
    rpost(
      {
        q: "(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)",
        regex: true,
        case: true,
        replace: "$11|$1|$10|$01",
        buffers: { "README.md": "abcdefghijk\n" },
        path: "README.md",
      },
      "two-digit groups",
    ),
    rpost({ q: "price: (\\d+)", regex: true, replace: "cost=$1", path: "notes/regex.txt" }),
    rpost(
      { q: "(a)+", regex: true, replace: "x", path: "notes/dup.txt" },
      "a group under a quantifier, no `$`",
    ),
    rpost(
      { q: "(a)+", regex: true, replace: "[$1]", path: "notes/dup.txt" },
      "a group under a quantifier, `$1`",
      "delegates",
    ),
    rpost(
      { q: "(ab)+", regex: true, replace: "[$1]", path: "notes/dup.txt" },
      "a group under a quantifier, `$1` again",
      "delegates",
    ),
    rpost({ q: "ne+dle", regex: true, replace: "$$&", path: "README.md" }),
    rpost(
      { q: "needle", regex: true, replace: "é$é", path: "README.md" },
      "a `$` before a non-ASCII character",
      "delegates",
    ),
    rpost(
      { q: "needle", regex: true, replace: "$²", path: "README.md" },
      "a `$` before a superscript digit",
      "refuses",
    ),
    rpost(
      { q: "needle", regex: "1", replace: "X", path: "README.md" },
      "regex as a string reads false",
    ),
    rpost(
      { q: "needle", regex: 1, replace: "X", path: "README.md" },
      "regex as a number reads false",
    ),
    rpost(
      { q: "NEEDLE", case: "yes", replace: "X", path: "README.md" },
      "case as a string reads false",
    ),
    rpost({ q: "needle", replace: "😀", path: "README.md" }, "an astral replacement"),
    rpost({ q: "needle", replace: "HAY", path: "notes/crlf.txt" }, "CRLF kept"),
    rpost({ q: "needle", replace: "HAY", path: "notes/cr_only.txt" }, "a lone carriage return"),
    rpost({ q: "needle", replace: "HAY", path: "notes/mixed_end.txt" }),
    rpost({ q: "needle", replace: "HAY", path: "notes/bom.txt" }),
    rpost({ q: "needle", replace: "HAY", path: "notes/no_newline.txt" }),
    rpost({ q: "needle", replace: "HAY", path: "notes/nul.txt" }, "a file with a NUL byte"),
    rpost({ q: "needle", replace: "HAY", path: "notes/latin1.txt" }, "a file that is not UTF-8"),
    rpost({ q: "needle", replace: "HAY", path: "data/pic.bin" }, "a binary file"),
    rpost({ q: "(", regex: true, replace: "x" }, "a pattern Python refuses", "refuses"),
    rpost({ q: "x", replace: "y", path: "../outside" }, "a path outside", "refuses"),
    rpost({ q: "x", replace: "y", path: "/etc/passwd" }, "an absolute path", "refuses"),
    rpost({ q: "x", replace: "y", path: "a\u0000b" }, "a NUL in the path", "refuses"),
    rpost(
      { q: "x", replace: "y", path: "link_out/secret.txt" },
      "a link out of the workspace",
      "refuses",
    ),
    rpost({ q: "x", replace: "y", include: "[" }, "a glob that is a literal bracket"),
    rpost({ q: "x", replace: "y", include: "[z-a]" }, "a glob Python refuses", "refuses"),
    rpost("not json", "not JSON", "refuses"),
    rpost({ q: 5, replace: "y" }, "a number for q", "delegates"),
    rpost(
      { q: "needle", replace: 5, path: "README.md" },
      "a number for the replacement",
      "delegates",
    ),
    rpost({ q: "needle", replace: "y", path: 5 }, "a number for the path", "delegates"),
    rpost(
      { q: "needle", replace: "y", line: true, path: "README.md" },
      "a boolean line",
      "delegates",
    ),
    rpost({ q: "needle", replace: "y", path: ["a"] }, "an array path", "delegates"),
    rpost({ q: "needle", replace: "y", include: [] }, "an empty array for a glob"),
  ];
}
