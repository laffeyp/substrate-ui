// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The file service's search: the lines of a workspace's files that match, and the files and folders
// whose path does. It also runs a job of either kind, a search or a replace, on the thread that
// calls it.
//
// The answer is the daemon's (`backend/workspace/search.py` `workspace_search`), with ranges in
// UTF-16 units. The walk is `listing.ts`'s with the search's include and exclude globs, and an
// unsaved text the request carries is searched in place of the file on disk. A null answer is the
// daemon's to give: a query that does not compile, or a form the host cannot show it reads as
// Python does.

import { Signal } from "../shared/signals.gen";
import { Unsupported, byCodePoint, jsonText } from "./daemon_forms";
import { searchGlobs, walkFiles, type Walked } from "./listing";
import { readReplace } from "./replace";
import {
  replaceArgsFromBody,
  searchArgsFromBody,
  searchArgsFromQuery,
  type SearchArgs,
} from "./search_arguments";
import type { SearchJob, SearchReport, SearchSuccess } from "./search_job";
import { compileQuery, spansOf, type Compiled } from "./search_pattern";
import { Pacer, pyLines, readText, under } from "./search_text";

const MAX_LINES = 2000;
const MAX_TEXT = 1000;
const MAX_NAMES = 500;

interface Hit {
  line: number;
  text: string;
  ranges: Array<[number, number]>;
}
interface FileHits {
  path: string;
  lines: Hit[];
}

interface Tally {
  lines: number;
  matches: number;
  truncated: boolean;
  buffers: number;
}

function cutText(line: string): { text: string; cap: number } {
  if (line.length <= MAX_TEXT) return { text: line, cap: line.length };
  let at = 0;
  for (let kept = 0; kept < MAX_TEXT && at < line.length; kept += 1)
    at += (line.codePointAt(at) as number) > 0xffff ? 2 : 1;
  return { text: line.slice(0, at), cap: at };
}

function hitsOf(text: string, compiled: Compiled, tally: Tally, into: Hit[]): void {
  let number = 0;
  for (const [line] of pyLines(text)) {
    number += 1;
    const ranges = spansOf(compiled, line);
    if (ranges.length === 0) continue;
    if (tally.lines === MAX_LINES) {
      tally.truncated = true;
      return;
    }
    const { text: kept, cap } = cutText(line);
    into.push({ line: number, text: kept, ranges: ranges.filter(([start]) => start < cap) });
    tally.lines += 1;
    tally.matches += ranges.length;
  }
}

async function textFor(
  base: string,
  rel: string,
  buffers: ReadonlyMap<string, string>,
  tally: Tally,
): Promise<string | null> {
  const buffer = buffers.get(rel);
  if (buffer !== undefined) {
    tally.buffers += 1;
    return buffer;
  }
  return (await readText(under(base, rel)))?.text ?? null;
}

const countPoints = (text: string): number => Array.from(text).length;

function nameMatches(
  paths: readonly string[],
  compiled: Compiled,
): Array<{ path: string; kind: string; ranges: Array<[number, number]> }> {
  const dirs = new Set<string>();
  for (const path of paths) {
    const parts = path.split("/");
    for (let n = 1; n < parts.length; n += 1) dirs.add(parts.slice(0, n).join("/"));
  }
  const found: Array<{
    rank: number;
    length: number;
    path: string;
    kind: string;
    ranges: Array<[number, number]>;
  }> = [];
  const consider = (path: string, kind: string): void => {
    if (compiled.regex && path.includes("\n"))
      throw new Unsupported("a path with a line feed, which Python's `.` and `$` read differently");
    const spans = spansOf(compiled, path);
    if (spans.length === 0) return;
    const at = path.lastIndexOf("/") + 1;
    found.push({
      rank: spans.some(([start]) => start >= at) ? 0 : 1,
      length: countPoints(path),
      path,
      kind,
      ranges: spans,
    });
  };
  for (const dir of [...dirs].sort(byCodePoint)) consider(dir, "dir");
  for (const path of paths) consider(path, "file");
  found.sort(
    (left, right) =>
      left.rank - right.rank || left.length - right.length || byCodePoint(left.path, right.path),
  );
  return found.slice(0, MAX_NAMES).map(({ path, kind, ranges }) => ({ path, kind, ranges }));
}

const NOTHING = {
  names: [],
  files: [],
  lines: 0,
  matches: 0,
  truncated: false,
  buffers: 0,
  unreadable: 0,
};

function searchReport(
  session: string,
  args: SearchArgs,
  out: {
    files: unknown[];
    lines: number;
    matches: number;
    truncated: boolean;
    buffers: number;
    unreadable: number;
    names: unknown[];
  },
): SearchReport {
  const payload = {
    session_id: session,
    regex: args.regex,
    word: args.word,
    files: out.files.length,
    lines: out.lines,
    matches: out.matches,
    truncated: out.truncated,
    buffers: out.buffers,
    unreadable: out.unreadable,
    names: out.names.length,
  };
  return { name: Signal.FILES_SEARCHED, payload };
}

async function searchFiles(
  base: string,
  walked: Walked,
  args: SearchArgs,
  compiled: Compiled,
  pacer: Pacer,
): Promise<{ files: FileHits[]; tally: Tally }> {
  const tally: Tally = { lines: 0, matches: 0, truncated: walked.truncated, buffers: 0 };
  const files: FileHits[] = [];
  for (const rel of walked.paths) {
    await pacer.tick();
    const text = await textFor(base, rel, args.buffers, tally);
    if (text === null) continue;
    const lines: Hit[] = [];
    hitsOf(text, compiled, tally, lines);
    if (lines.length > 0) files.push({ path: rel, lines });
    if (tally.lines === MAX_LINES && tally.truncated) break;
  }
  return { files, tally };
}

export async function readSearch(
  base: string,
  args: SearchArgs,
  session: string,
  signal: AbortSignal,
): Promise<SearchSuccess | null> {
  try {
    if (args.q === "")
      return { body: jsonText(NOTHING), report: searchReport(session, args, NOTHING) };
    const compiled = compileQuery(args);
    const walked = await walkFiles(base, {
      include: searchGlobs(args.include),
      exclude: searchGlobs(args.exclude),
    });
    const names = nameMatches(walked.paths, compiled);
    const { files, tally } = await searchFiles(base, walked, args, compiled, new Pacer(signal));
    const out = {
      names,
      files,
      lines: tally.lines,
      matches: tally.matches,
      truncated: tally.truncated,
      buffers: tally.buffers,
      unreadable: walked.unreadable,
    };
    return { body: jsonText(out), report: searchReport(session, args, out) };
  } catch {
    return null;
  }
}

export async function runSearchJob(
  job: SearchJob,
  signal: AbortSignal,
): Promise<SearchSuccess | null> {
  try {
    if (job.kind === "search")
      return await readSearch(
        job.base,
        job.body === undefined ? searchArgsFromQuery(job.query) : searchArgsFromBody(job.body),
        job.session,
        signal,
      );
    return job.body === undefined
      ? null
      : await readReplace(job.base, replaceArgsFromBody(job.body), job.session, signal);
  } catch {
    return null;
  }
}
