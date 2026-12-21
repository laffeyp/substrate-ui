// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The file service's replace: the new text of each file a replace would change, and the hash of the
// bytes it was read at. Nothing is written.
//
// The answer is the daemon's (`backend/workspace/search.py` `workspace_replace`). An unsaved text
// the request carries is changed in place of the file on disk. `$1`, `$&` and `$$` in the
// replacement are read as the daemon reads them, and a form the two engines hold differently is the
// daemon's.

import { createHash } from "node:crypto";
import { Signal, type FilesReplacePreparedScope } from "../shared/signals.gen";
import { Unsupported, jsonText, resolveWithin } from "./daemon_forms";
import { searchGlobs, walkFiles } from "./listing";
import type { ReplaceArgs } from "./search_arguments";
import type { SearchSuccess } from "./search_job";
import { compileQuery, type Compiled } from "./search_pattern";
import { Pacer, pyLines, readText, under } from "./search_text";

export function expandReplacement(
  template: string,
  found: RegExpExecArray,
  groups: number,
): string {
  const out: string[] = [];
  let at = 0;
  while (at < template.length) {
    const char = template[at];
    const next = template[at + 1] ?? "";
    if (char === "$") at = expandDollar(template, at, next, found, groups, out);
    else if (char === "\\" && next in ESCAPED) {
      out.push(ESCAPED[next]);
      at += 2;
    } else {
      out.push(char);
      at += 1;
    }
  }
  return out.join("");
}

const ESCAPED: Record<string, string> = { n: "\n", t: "\t", "\\": "\\" };

function expandDollar(
  template: string,
  at: number,
  next: string,
  found: RegExpExecArray,
  groups: number,
  out: string[],
): number {
  if (/[^\x00-\x7f]/.test(template.slice(at + 1, at + 3)))
    throw new Unsupported("a character after `$` that Python's isdigit reads");
  if (next === "$") {
    out.push("$");
    return at + 2;
  }
  if (next === "&") {
    out.push(found[0]);
    return at + 2;
  }
  if (/^[0-9]$/.test(next)) {
    const two = template.slice(at + 1, at + 3);
    const k = /^[0-9]+$/.test(two) && Number(two) <= groups ? Number(two) : Number(next);
    if (k > 0 && k <= groups) {
      out.push(found[k] ?? "");
      return at + 1 + String(k).length;
    }
  }
  out.push("$");
  return at + 1;
}

export function replaceIn(
  text: string,
  compiled: Compiled,
  args: ReplaceArgs,
): { text: string; count: number } {
  const out: string[] = [];
  let done = 0;
  let number = 0;
  for (const [body, end] of pyLines(text)) {
    number += 1;
    if (args.line !== null && number !== args.line) {
      out.push(body + end);
      continue;
    }
    const result = replaceLine(body, compiled, args);
    done += result.count;
    out.push(result.text + end);
  }
  return { text: out.join(""), count: done };
}

function replaceLine(
  body: string,
  compiled: Compiled,
  args: ReplaceArgs,
): { text: string; count: number } {
  if (compiled.avoid?.test(body))
    throw new Unsupported("a text that holds a character the two engines read differently");
  const { rx } = compiled;
  const pieces: string[] = [];
  let from = 0;
  let seen = 0;
  let count = 0;
  rx.lastIndex = 0;
  for (let found = rx.exec(body); found !== null; found = rx.exec(body)) {
    if (found[0].length === 0) throw new Unsupported("an empty match");
    pieces.push(body.slice(from, found.index));
    from = found.index + found[0].length;
    seen += 1;
    if (args.index !== null && seen - 1 !== args.index) {
      pieces.push(found[0]);
      continue;
    }
    count += 1;
    pieces.push(
      compiled.regex
        ? expandReplacement(args.replacement, found, compiled.groups)
        : args.replacement,
    );
  }
  pieces.push(body.slice(from));
  return { text: pieces.join(""), count };
}

async function replacePaths(base: string, args: ReplaceArgs): Promise<string[]> {
  if (args.path !== null) {
    if ((await resolveWithin(base, args.path)) === null)
      throw new Unsupported("a path outside the workspace");
    return [args.path];
  }
  return (
    await walkFiles(base, {
      include: searchGlobs(args.include),
      exclude: searchGlobs(args.exclude),
    })
  ).paths;
}

interface Replaced {
  path: string;
  text: string;
  before: string;
  sha256: string;
  replaced: number;
  buffer: boolean;
}

async function replaceFile(
  base: string,
  rel: string,
  compiled: Compiled,
  args: ReplaceArgs,
): Promise<Replaced | null> {
  const disk = await readText(under(base, rel));
  const buffer = args.buffers.get(rel);
  const before = buffer ?? disk?.text;
  if (before === undefined) return null;
  const result = replaceIn(before, compiled, args);
  if (result.count === 0) return null;
  const sha256 = disk === null ? "" : createHash("sha256").update(disk.data).digest("hex");
  return {
    path: rel,
    text: result.text,
    before,
    sha256,
    replaced: result.count,
    buffer: buffer !== undefined,
  };
}

export async function readReplace(
  base: string,
  args: ReplaceArgs,
  session: string,
  signal: AbortSignal,
): Promise<SearchSuccess | null> {
  try {
    if (args.q === "") {
      await replacePaths(base, args);
      return replaceResult(session, args.scope, [], 0);
    }
    const compiled = compileQuery(args);
    if (args.regex && compiled.capturesQuantified && args.replacement.includes("$"))
      throw new Unsupported("a group under a quantifier that the replacement may read");
    const pacer = new Pacer(signal);
    const files: Replaced[] = [];
    let total = 0;
    for (const rel of await replacePaths(base, args)) {
      await pacer.tick();
      const done = await replaceFile(base, rel, compiled, args);
      if (done === null) continue;
      files.push(done);
      total += done.replaced;
    }
    return replaceResult(session, args.scope, files, total);
  } catch {
    return null;
  }
}

function replaceResult(
  session: string,
  scope: FilesReplacePreparedScope,
  files: readonly Replaced[],
  replaced: number,
): SearchSuccess {
  const payload = { session_id: session, scope, files: files.length, replaced };
  return {
    body: jsonText({ files, replaced }),
    report: { name: Signal.FILES_REPLACE_PREPARED, payload },
  };
}
