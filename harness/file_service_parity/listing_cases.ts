// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The requests of the listing group for /files, /files/list and /files/find: folders, the whole
// workspace and one folder of it, and the find by name with its 512-file cut. What the service host
// does not read as Python does (an ignore class outside its subset, an ignore file that is not
// UTF-8, a name holding U+FFFD or a code point the two lower-case differently, a time next to the
// epoch) is the daemon's.

import { CASE_SESSION, type Make, type ReadCase } from "./read_cases";

export function listingCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  return [
    ...folderCases(make("files")),
    ...listAllCases(make("files/list")),
    ...findCases(make("files/find")),
  ];
}

function folderCases(f: Make): ReadCase[] {
  const served = [
    "",
    "?dir=",
    "?dir=.",
    "?dir=src",
    "?dir=src/",
    "?dir=src/deep/",
    "?dir=src/deep/nested",
    "?dir=./src",
    "?dir=src/../src",
    "?dir=src//deep",
    "?dir=link_dir",
    "?dir=link_dir/deep",
    "?dir=sort",
    "?dir=big",
    "?dir=times",
    "?dir=nl",
    "?dir=empty",
    "?dir=dir%20with%20spaces",
    "?dir=dir+with+spaces",
    "?dir=d%C3%A9j%C3%A0",
    "?dir=%E6%97%A5%E6%9C%AC",
    "?dir=%73rc",
    "?dir=sub",
    "?dir=docs",
    "?dir=crlf",
    "?dir=uni",
    "?dir=bom",
    "?dir=isdir",
    "?dir=src&dir=sub",
    "?dir=&dir=src",
    "?DIR=src",
    "?dir=src&x=1",
    "?dir=multi/a",
    "?dir=.substrate-write-dir",
    "?dir=.git",
  ];
  const refused = [
    "?dir=..",
    "?dir=/etc",
    "?dir=a%00b",
    "?dir=link_out",
    "?dir=README.md",
    "?dir=nope",
    "?dir=link_file",
    "?dir=link_broken",
    "?dir=link_abs",
    "?dir=../outside",
    "?dir=src/../..",
    "?dir=link_dir/../..",
    "?dir=%2e%2e",
    "?dir=fifo_pipe",
    "?dir=nope/deeper",
  ];
  return [
    ...served.map((query) => f(query)),
    ...refused.map((query) => f(query, query, "refuses")),
    f("?dir=locked", "?dir=locked", "faults"),
  ];
}

function listAllCases(l: Make): ReadCase[] {
  const under = ["?dir=src", "?dir=src/deep", "?dir=sub", "?dir=big", "?dir=."];
  const delegated = ["?dir=nope", "?dir=link_dir", "?dir=..", "?dir=README.md", "?dir=/etc"];
  return [
    l("", "the whole workspace"),
    l("?x=1", "a query it ignores"),
    ...under.map((query) => l(query, query, "under")),
    ...delegated.map((query) => l(query, query, "delegates")),
  ];
}

function findCases(q: Make): ReadCase[] {
  const served = [
    "?q=util",
    "?q=DEEP",
    "?q=ap&fuzzy=1",
    "?q=n",
    "?q=needle",
    "?q=debug",
    "",
    "?q=",
    "?q=%20",
    "?q=a.b",
    "?q=a%2Bb",
    "?q=a+b",
    "?q=%28",
    "?q=%5B",
    "?q=%5C",
    "?q=*",
    "?q=txt&fuzzy=1",
    "?q=txt&fuzzy=true",
    "?q=a&fuzzy=1&fuzzy=0",
    "?q=a&fuzzy=&fuzzy=1",
    "?q=a&fuzzy=0",
    "?q=%CF%83",
    "?q=%CF%82",
    "?q=%C4%B0",
    "?q=i",
    "?q=%C3%9F",
    "?q=%E1%BA%9E",
    "?q=ab&fuzzy=1",
    "?q=ab",
    "?q=%F0%9F%98%80",
    "?q=%F0%9F%98%80%F0%9F%98%80&fuzzy=1",
    "?q=file-",
    "?q=file-&fuzzy=1",
    "?q=f-1&fuzzy=1",
    "?q=big",
    "?q=sort",
    "?q=.",
    "?q=%2F",
    "?q=%7B",
    "?q=%24",
    "?q=%5E",
    "?q=%7C",
    "?q=%E2%80%A8",
    "?q=gen",
    "?q=only",
    "?q=keep",
    "?q=x&fuzzy=1",
    "?q=ZED",
    "?q=zeta",
    "?q=%C3%9Cn",
    "?q=%C3%BCn",
    "?q=%EF%BD%86",
    "?q=%EF%AC%81",
    "?q=nope",
  ];
  return served.map((query) => q(query));
}

export function oddCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  const files = make("files");
  const list = make("files/list");
  const find = make("files/find");
  return [
    files("?dir=oddrules"),
    files("?dir=badutf"),
    list(
      "",
      "an ignore class outside the subset and an ignore file that is not UTF-8",
      "delegates",
    ),
    find("?q=x", "?q=x", "delegates"),
    find("", "no query: nothing walked"),
    files("?dir=epoch", "?dir=epoch (a modified time next to the epoch)", "delegates"),
    files("?dir=zero"),
    files("?dir=exotic", "?dir=exotic (U+A7CE)", "delegates"),
    files("?dir=fffd", "?dir=fffd (U+FFFD)", "delegates"),
  ];
}

export function lowerCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  return [
    make("files/list")("", "a name holding U+A7CE"),
    make("files/find")("?q=plain", "?q=plain beside a name holding U+A7CE", "delegates"),
    make("files/find")("", "no query"),
  ];
}

export function capCases(): ReadCase[] {
  const make =
    (route: string): Make =>
    (query, name = query, kind = "serves") => ({
      name: `${route} ${name}`,
      target: `/api/session/${CASE_SESSION}/${route}${query}`,
      kind,
    });
  const list = make("files/list");
  const find = make("files/find");
  return [
    list("", "50,000 files and truncated"),
    find("?q=xx", "?q=xx (512 matches: not truncated)"),
    find("?q=yy", "?q=yy (513 matches: truncated)"),
    find("?q=f0000", "?q=f0000 inside the cut"),
    find("?q=f4", "?q=f4 (past the cut)"),
    make("files")("?dir=many", "?dir=many (50,001 entries)"),
  ];
}
