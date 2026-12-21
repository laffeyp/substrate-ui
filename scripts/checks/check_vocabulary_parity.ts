#!/usr/bin/env npx tsx
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
/**
 * Checks that the app's code and its locked signal vocabulary name the same tags.
 *
 * It reads the window, Electron's processes and the server, and fails when:
 *   - an emit call passes a tag as a string and not as Signal.<TAG>;
 *   - a live tag is emitted nowhere and is not listed in
 *     src/renderer/vocabulary/signals/unemitted.json, or is listed there and emitted;
 *   - a field has no type the generator reads, or bears a name that evidence rule E1 bans;
 *   - an emitted tag is not declared, or is retired;
 *   - a folder or file it is set to read is gone or gives no source.
 *
 * Usage:  npx tsx scripts/checks/check_vocabulary_parity.ts
 * Exit:   0 on parity, 1 on drift or an empty path, 2 when the vocabulary cannot be read.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

type Tag = {
  name: string;
  category: string;
  stratum: string;
  payload: string[];
  optional_payload: string[];
  field_types?: Record<string, string>;
  retired?: boolean;
  replaced_by?: string | null;
};

type Lock = {
  vocabulary_version: string;
  locked: boolean;
  tag_count: number;
  categories: string[];
  strata: string[];
  tags: Tag[];
};

type Emits = { sites: Map<string, string[]>; rawCalls: string[] };

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..", "..");
const LOCK_PATH = join(
  REPO_ROOT,
  "src",
  "renderer",
  "vocabulary",
  "signals",
  "versions",
  "current.json",
);
const SCAN_PATHS = [
  join(REPO_ROOT, "src", "renderer", "main.tsx"),
  join(REPO_ROOT, "src", "renderer", "controller"),
  join(REPO_ROOT, "src", "renderer", "transport"),
  join(REPO_ROOT, "src", "renderer", "instrumentation"),
  join(REPO_ROOT, "src", "renderer", "vocabulary"),
  join(REPO_ROOT, "src", "renderer", "display_settings"),
  join(REPO_ROOT, "src", "renderer", "window"),
  join(REPO_ROOT, "src", "renderer", "app"),
  join(REPO_ROOT, "src", "renderer", "surface"),
  join(REPO_ROOT, "src", "renderer", "editor"),
  join(REPO_ROOT, "src", "renderer", "views"),
  join(REPO_ROOT, "src", "main"),
  join(REPO_ROOT, "src", "preload"),
  join(REPO_ROOT, "src", "window_host"),
  join(REPO_ROOT, "src", "service_host"),
  join(REPO_ROOT, "src", "shared"),
  join(REPO_ROOT, "server.py"),
  join(REPO_ROOT, "backend"),
  join(REPO_ROOT, "topologies"),
  join(REPO_ROOT, "command_line"),
];
const SCAN_EXTS = new Set([".ts", ".tsx", ".js", ".py"]);
const UNEMITTED_PATH = join(
  REPO_ROOT,
  "src",
  "renderer",
  "vocabulary",
  "signals",
  "unemitted.json",
);
const TYPE_RE =
  /^(int|float|string|bool|object|list\b.*|enum [a-z0-9_]+( \| [a-z0-9_]+)*)( or null)?$/;
const BANNED_FIELDS = new Set([
  "text",
  "content",
  "prompt",
  "output",
  "token",
  "password",
  "key_value",
]);
const SKIP_DIRS = new Set(["node_modules", "dist", "_deprecated", "signals", "__tests__"]);

const EMIT_FUNCTIONS = ["emit", "emitSignal", "sddEmit", "traceEmit", "mainRecord"];
const EMIT_CALL = `\\b(?:${EMIT_FUNCTIONS.join("|")})\\s*\\(\\s*`;
const NAMED_RE = new RegExp(`${EMIT_CALL}Signal\\.([A-Z][A-Z0-9_]*)\\b`, "g");
const RAW_RE = new RegExp(`${EMIT_CALL}["']([A-Z][A-Z0-9_]*)["']`, "g");
const GENERATED = new Set([
  "src/renderer/vocabulary/signals.gen.ts",
  "src/shared/signals.gen.ts",
  "signals_gen.py",
]);

function say(message: string): void {
  console.error(`[vm-vocab-parity] ${message}`);
}

function refuse(message: string): never {
  say(message);
  process.exit(2);
}

function readText(path: string, failure: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    refuse(`${failure}: ${(error as Error).message}`);
  }
}

function loadLock(): Lock {
  const text = readText(LOCK_PATH, `cannot read lock file at ${LOCK_PATH}`);
  try {
    return JSON.parse(text) as Lock;
  } catch (error) {
    refuse(`lock file is not valid JSON: ${(error as Error).message}`);
  }
}

function loadUnemitted(): Set<string> {
  const failure = `cannot read ${UNEMITTED_PATH}`;
  const text = readText(UNEMITTED_PATH, failure);
  try {
    return new Set((JSON.parse(text) as { tags: string[] }).tags);
  } catch (error) {
    refuse(`${failure}: ${(error as Error).message}`);
  }
}

function tagFaults(tag: Tag, lock: Lock): string[] {
  const faults: [boolean, string][] = [
    [!lock.categories.includes(tag.category), `unknown category ${tag.category}`],
    [!lock.strata.includes(tag.stratum), `unknown stratum ${tag.stratum}`],
    [!Array.isArray(tag.payload), "payload must be an array"],
    [!Array.isArray(tag.optional_payload), "optional_payload must be an array"],
  ];
  return faults.filter(([found]) => found).map(([, fault]) => `${tag.name}: ${fault}`);
}

function lockFaults(lock: Lock): string[] {
  const seen = new Set<string>();
  const faults: string[] = [];
  for (const tag of lock.tags) {
    if (!tag.name || !/^[A-Z][A-Z0-9_]*$/.test(tag.name)) {
      faults.push(`bad tag name: ${JSON.stringify(tag.name)}`);
      continue;
    }
    if (seen.has(tag.name)) faults.push(`duplicate tag: ${tag.name}`);
    seen.add(tag.name);
    faults.push(...tagFaults(tag, lock));
  }
  if (typeof lock.tag_count === "number" && lock.tag_count !== lock.tags.length) {
    faults.push(`tag_count ${lock.tag_count} does not match tags.length ${lock.tags.length}`);
  }
  return faults;
}

function refuseBrokenLock(lock: Lock): void {
  if (!Array.isArray(lock.categories) || lock.categories.length === 0)
    refuse("lock.categories must be a non-empty array");
  if (!Array.isArray(lock.strata) || lock.strata.length === 0)
    refuse("lock.strata must be a non-empty array");
  if (!Array.isArray(lock.tags)) refuse("lock.tags must be an array");
  const faults = lockFaults(lock);
  if (faults.length === 0) return;
  for (const fault of faults) say(`  ${fault}`);
  refuse(`lock file failed structural validation (${faults.length} error(s))`);
}

function sourcesUnder(path: string): string[] {
  const found = statSync(path, { throwIfNoEntry: false });
  if (found === undefined) return [];
  if (!found.isDirectory()) return SCAN_EXTS.has(extname(path)) ? [path] : [];
  return readdirSync(path)
    .filter((entry) => !SKIP_DIRS.has(entry) && !entry.startsWith("."))
    .flatMap((entry) => sourcesUnder(join(path, entry)));
}

function pathsWithoutSource(): string[] {
  return SCAN_PATHS.filter((path) => sourcesUnder(path).length === 0).map((path) =>
    relative(REPO_ROOT, path),
  );
}

function findEmits(): Emits {
  const sites = new Map<string, string[]>();
  const rawCalls: string[] = [];
  for (const file of SCAN_PATHS.flatMap(sourcesUnder)) {
    const path = relative(REPO_ROOT, file);
    if (GENERATED.has(path)) continue;
    const text = readFileSync(file, "utf8");
    for (const tag of new Set([...text.matchAll(NAMED_RE)].map((call) => call[1])))
      sites.set(tag, [...(sites.get(tag) ?? []), path]);
    for (const call of text.matchAll(RAW_RE))
      rawCalls.push(`${path}:${text.slice(0, call.index).split("\n").length}: ${call[0]}`);
  }
  return { sites, rawCalls };
}

function fieldFaults(tag: Tag): string[] {
  const types = tag.field_types ?? {};
  return [...tag.payload, ...tag.optional_payload].flatMap((field) => {
    const faults = BANNED_FIELDS.has(field) ? ["a field name E1 bans"] : [];
    if (!(field in types)) faults.push("no field_types entry");
    else if (!TYPE_RE.test(types[field].replace(/\s*\([^)]*\)/g, "").trim()))
      faults.push(`type "${types[field]}" is not one the generator reads`);
    return faults.map((fault) => `${tag.name}.${field}: ${fault}`);
  });
}

function listFaults(lock: Lock, sites: Map<string, string[]>, listed: Set<string>): string[] {
  const declared = new Set(lock.tags.map((tag) => tag.name));
  return [...listed].flatMap((tag) => {
    const faults = declared.has(tag) ? [] : [`${tag}: in unemitted.json but not declared`];
    const emittedAt = sites.get(tag);
    if (emittedAt !== undefined)
      faults.push(
        `${tag}: emitted at ${emittedAt.join(", ")} but still in unemitted.json; take it off the list`,
      );
    return faults;
  });
}

function neverEmitted(lock: Lock, sites: Map<string, string[]>, listed: Set<string>): string[] {
  const live = lock.tags.filter((tag) => tag.retired !== true).map((tag) => tag.name);
  return live
    .filter((tag) => !sites.has(tag) && !listed.has(tag))
    .map((tag) => `${tag}: declared, never emitted, and not in unemitted.json`);
}

function problemsOf(lock: Lock, emits: Emits, listed: Set<string>): string[] {
  return [
    ...emits.rawCalls.map(
      (call) => `raw tag string at an emit call (name it Signal.<TAG>): ${call}`,
    ),
    ...lock.tags.flatMap(fieldFaults),
    ...listFaults(lock, emits.sites, listed),
    ...neverEmitted(lock, emits.sites, listed),
  ];
}

function reportProblems(lock: Lock, problems: string[]): void {
  say(`DRIFT against vocabulary ${lock.vocabulary_version}: ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  ${problem}`);
}

function reportSites(heading: string, sites: string[]): void {
  console.error(`  ${heading}`);
  for (const site of sites) console.error(`    at ${site}`);
}

function reportUndeclared(lock: Lock, undeclared: [string, string[]][]): void {
  say(
    `DRIFT: ${undeclared.length} tag(s) emitted in code but not in lock ${lock.vocabulary_version}:`,
  );
  for (const [tag, sites] of undeclared) reportSites(tag, sites);
  say(
    "Add to src/renderer/vocabulary/signals/versions/current.json (via proposal + version bump) or remove the emit.",
  );
}

function reportRetired(lock: Lock, retired: [Tag, string[]][]): void {
  say(
    `DRIFT: ${retired.length} tag(s) emitted but marked retired in lock ${lock.vocabulary_version}:`,
  );
  for (const [tag, sites] of retired) {
    const replacement = tag.replaced_by ? `; replaced_by: ${tag.replaced_by}` : "";
    reportSites(`${tag.name} (retired${replacement})`, sites);
  }
}

function reportParity(lock: Lock, emitted: number, listed: number): void {
  const retired = lock.tags.filter((tag) => tag.retired === true).length;
  const live = lock.tags.length - retired;
  console.log(
    `[vm-vocab-parity] OK — vocabulary ${lock.vocabulary_version} (${lock.tags.length} tags: ${live} live + ${retired} retired, locked=${lock.locked}); ` +
      `code emits ${emitted} distinct live tag(s) across window, main and server, all locked; ${listed} declared tag(s) await emit sites (unemitted.json).`,
  );
}

function main(): number {
  const lock = loadLock();
  refuseBrokenLock(lock);
  const empty = pathsWithoutSource();
  if (empty.length > 0) {
    for (const path of empty) say(`${path} gives no source file to read`);
    return 1;
  }
  const emits = findEmits();
  const listed = loadUnemitted();

  const problems = problemsOf(lock, emits, listed);
  if (problems.length > 0) {
    reportProblems(lock, problems);
    return 1;
  }
  const tags = new Map(lock.tags.map((tag) => [tag.name, tag]));
  const undeclared = [...emits.sites].filter(([name]) => !tags.has(name));
  if (undeclared.length > 0) {
    reportUndeclared(lock, undeclared);
    return 1;
  }
  const retired = lock.tags.filter((tag) => tag.retired === true && emits.sites.has(tag.name));
  if (retired.length > 0) {
    const inCode = [...emits.sites].flatMap(([name, sites]): [Tag, string[]][] =>
      retired.filter((tag) => tag.name === name).map((tag) => [tag, sites]),
    );
    reportRetired(lock, inCode);
    return 1;
  }
  reportParity(lock, emits.sites.size, listed.size);
  return 0;
}

process.exit(main());
