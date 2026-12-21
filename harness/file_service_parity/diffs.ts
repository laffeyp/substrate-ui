// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The diff group: what the daemon says of the first repository, then every workspace with its
// cases. Reading a repository writes no object into it and leaves no lock.

import * as fs from "node:fs";
import { join } from "node:path";
import { scratchDir } from "../library/scratch_folders";
import { daemonGet } from "./answers";
import {
  OUTER_PATHS,
  SUB_PATHS,
  diffCase,
  pathCases,
  pathQuery,
  repoDiffCases,
  repositoriesCases,
  shapeCases,
} from "./diff_cases";
import { caseGitCancel, caseGitMissingAndSlow, failureWorld } from "./diff_git_failures";
import {
  bulkWorkspace,
  diffRepoWorkspace,
  innerWorkspaces,
  quotepathWorkspace,
  racyWorkspace,
  repositoriesWorkspace,
  shapesWorkspaces,
} from "./diff_workspaces";
import type { ReadCase } from "./read_cases";
import { runReadCase } from "./read_checks";
import { caseReadRefusals } from "./read_refusals";
import { openWorld } from "./read_world";
import { timed, checks } from "./report";
import { session } from "./test_daemon";
import type { Fixture } from "./workspaces";

async function diffWorld(
  daemonSocket: string,
  fixture: Fixture,
  cases: ReadCase[],
  refusals = false,
): Promise<void> {
  const opened = await openWorld(daemonSocket, fixture);
  for (const c of cases) await runReadCase(opened.world, c);
  if (refusals)
    await caseReadRefusals(opened.world, opened.real, opened.hostLink, [
      ["diff", "diff"],
      ["diff", "diff?path=a.txt"],
    ]);
  opened.close();
}

function gitObjects(ws: string): { objects: string[]; locked: boolean } {
  const names = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((entry) =>
        entry.isDirectory()
          ? names(join(dir, entry.name)).map((name) => `${entry.name}/${name}`)
          : [entry.name],
      );
  return {
    objects: names(join(ws, ".git", "objects")).sort(),
    locked: fs.existsSync(join(ws, ".git", "index.lock")),
  };
}

const CHANGE = { ADDED: "A", MODIFIED: "M", DELETED: "D" } as const;

const QUOTEPATH_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ['"\\303\\251.txt"', "é.txt"],
  ['"\\346\\227\\245\\346\\234\\254.txt"', "日本.txt"],
];

const pathMatches = (got: string, want: string): boolean => {
  if (got === want) return true;
  return QUOTEPATH_ALIASES.some(
    ([quoted, plain]) => (want === quoted && got === plain) || (want === plain && got === quoted),
  );
};

async function checkDiffFacts(fixture: Fixture): Promise<void> {
  const sid = await session(fixture.ws);
  const read = async (query: string): Promise<Record<string, unknown>> =>
    JSON.parse(
      (await daemonGet(`/api/session/${sid}/diff${query}`)).body.toString("utf8"),
    ) as Record<string, unknown>;
  const whole = (await read("")).files as Array<{ path: string; status: string }>;
  const wants: Array<[string, string]> = [
    ["src/app.py", CHANGE.MODIFIED],
    ["README.md", CHANGE.DELETED],
    ["fresh.txt", CHANGE.ADDED],
    ["fresh_dir/deep/x.txt", CHANGE.ADDED],
    ["data/pic.bin", CHANGE.MODIFIED],
    ["data/gone.bin", CHANGE.DELETED],
    ["old_name.txt", CHANGE.DELETED],
    ["new_name.txt", CHANGE.ADDED],
    ["staged_old.txt", CHANGE.DELETED],
    ["staged_new.txt", CHANGE.ADDED],
    ["staged_new_file.txt", CHANGE.ADDED],
    ["mode.sh", CHANGE.MODIFIED],
    ['"\\303\\251.txt"', CHANGE.MODIFIED],
    ['"\\346\\227\\245\\346\\234\\254.txt"', CHANGE.ADDED],
    ["link_file", CHANGE.ADDED],
    ["link_out", CHANGE.ADDED],
  ];
  const missing = wants.filter(([path, status]) => {
    const found = whole.some((file) => file.status === status && pathMatches(file.path, path));
    return !found;
  });
  checks.check(
    "diff, the fixture: the daemon names a modified, an added, a deleted, a renamed (on disk and staged), a binary, an executable and a non-ASCII file, and an untracked file in a new folder",
    missing.length === 0,
    JSON.stringify(missing),
  );
  checks.check(
    "diff, the fixture: an ignored file is not listed",
    !whole.some((file) => ["debug.log", "build/out.js", "ignored_latin.log"].includes(file.path)),
  );
  const lines = async (rel: string): Promise<string> =>
    JSON.stringify(
      ((await read(pathQuery(rel))).hunks as Array<{ lines: string[] }>).map((hunk) => hunk.lines),
    );
  const facts: Array<[string, string]> = [
    ["latin.txt", '[["-café","+café!"]]'],
    ["crlf.txt", '[["-b","+B"]]'],
    ["line_seps.txt", '[["-a","+a"]]'],
    ["cr.txt", '[["-x","+x"]]'],
    ["dash.txt", '[["+-- A"],["-++ b"]]'],
    ["fresh_latin.txt", '[["+café"]]'],
    ["ignored_latin.log", "[]"],
    ["fresh.bin", JSON.stringify([["+\u0000\u0001\u0002"]])],
    ["utf16.txt", '[["+there"]]'],
    ["bom.txt", '[["-two","+TWO"]]'],
    ["bom_first.txt", '[["-one","+ONE"]]'],
    ["crlf_latin.txt", '[["-x","+y"]]'],
    ["crlf16.txt", '[["-x","+y"]]'],
    ["nonl.txt", '[["-a","+b"]]'],
  ];
  for (const [rel, want] of facts) {
    const got = await lines(rel);
    checks.check(`diff, the fixture: the daemon reads ${rel} as ${want}`, got === want, got);
  }
  checks.check(
    "diff, the fixture: big_lines.txt has three hunks",
    ((await read(pathQuery("big_lines.txt"))).hunks as unknown[]).length === 3,
  );
}

export async function caseDiffs(daemonSocket: string): Promise<void> {
  const repo = await timed("diff repository built", () =>
    diffRepoWorkspace(join(scratchDir("fsp-diff-"), "one")),
  );
  await timed("diff fixture facts", () => checkDiffFacts(repo));
  const objects = gitObjects(repo.ws);
  await diffWorld(daemonSocket, repo, repoDiffCases(), true);
  const after = gitObjects(repo.ws);
  checks.check(
    "diff, reading a repository writes no object and leaves no lock behind (a full `git add` of the new files into the scratch index would write a blob for each)",
    JSON.stringify(after.objects) === JSON.stringify(objects.objects) && !after.locked,
    `${objects.objects.length} object file(s) before, ${after.objects.length} after; lock ${String(after.locked)}`,
  );
  const shapes = shapesWorkspaces(scratchDir("fsp-diff-shapes-"));
  for (const fixture of [shapes.uncommitted, shapes.plain, shapes.broken])
    await diffWorld(daemonSocket, fixture, shapeCases());
  await diffWorld(
    daemonSocket,
    repositoriesWorkspace(scratchDir("fsp-diff-repos-")),
    repositoriesCases(),
  );
  const inner = innerWorkspaces(scratchDir("fsp-diff-inner-"));
  await diffWorld(daemonSocket, inner.outer, [
    diffCase("", "the whole workspace"),
    ...pathCases(OUTER_PATHS),
  ]);
  await diffWorld(daemonSocket, inner.sub, [
    diffCase("", "the whole workspace"),
    ...pathCases(SUB_PATHS.filter((rel) => !rel.startsWith("../"))),
  ]);
  await diffWorld(
    daemonSocket,
    inner.sub,
    SUB_PATHS.filter((rel) => rel.startsWith("../")).map((rel) =>
      diffCase(pathQuery(rel), rel, "refuses"),
    ),
  );
  await diffWorld(daemonSocket, inner.linked, [
    diffCase("", "the whole workspace"),
    ...pathCases(["pkg/a.py", "pkg/new.py", "vendor/lib/v.py"]),
  ]);
  const quote = quotepathWorkspace(scratchDir("fsp-diff-quote-"));
  await diffWorld(daemonSocket, quote, [
    diffCase("", "the whole workspace"),
    ...pathCases(["é.txt", "a b.txt", "n\u0085l.txt", "plain.txt", "tab\tname.txt"]),
  ]);
  await diffWorld(daemonSocket, racyWorkspace(scratchDir("fsp-diff-racy-")), [
    diffCase("", "the whole workspace"),
    diffCase("?path=r.txt"),
  ]);
  await diffWorld(daemonSocket, bulkWorkspace(scratchDir("fsp-diff-bulk-")), [
    diffCase("", "2,200 changes"),
    diffCase("?path=bulk/f0001.txt"),
    diffCase("?path=fresh/g0001.txt"),
  ]);
  const failures = failureWorld();
  await timed("diff git missing and slow", () => caseGitMissingAndSlow(failures));
  await timed("diff git cancel", () => caseGitCancel(failures));
}
