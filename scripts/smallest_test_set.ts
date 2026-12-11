// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// scripts/smallest_test_set.ts: the specs and gates a change reaches; --run runs them.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { gateIndex } from "../harness/gate_index";

const PRODUCT_ROOTS = ["web/", "electron/", "daemon/", "harness/"];
const PRODUCT_FILES = ["server.py"];
const TS_ROOTS = ["web", "electron", "harness"];
const PY_SEARCH_ROOTS = ["", "tests"];

function argumentOf(flag: string): string | undefined {
  const at = process.argv.indexOf(flag);
  return at === -1 ? undefined : process.argv[at + 1];
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
}

function git(args: string[]): string[] {
  const done = spawnSync("git", args, { encoding: "utf8" });
  if (done.status !== 0) {
    throw new Error(`git ${args.join(" ")}: ${done.stderr}`);
  }
  return lines(done.stdout);
}

function changedFiles(base: string): string[] {
  const tracked = git(["diff", "--name-only", base]);
  const untracked = git(["ls-files", "--others", "--exclude-standard"]);
  return [...new Set([...tracked, ...untracked])].sort();
}

function isProduct(path: string): boolean {
  return PRODUCT_FILES.includes(path) || PRODUCT_ROOTS.some((root) => path.startsWith(root));
}

function walk(dir: string, keep: (path: string) => boolean, out: string[] = []): string[] {
  if (!existsSync(dir)) {
    return out;
  }
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "__pycache__" || name.startsWith(".")) {
      continue;
    }
    const path = posix.join(dir, name);
    if (statSync(path).isDirectory()) {
      walk(path, keep, out);
    } else if (keep(path)) {
      out.push(path);
    }
  }
  return out;
}

interface CruiseModule {
  source: string;
  dependencies: { resolved: string }[];
}

function tsReverseGraph(): Map<string, Set<string>> {
  const done = spawnSync(
    "npx",
    ["depcruise", ...TS_ROOTS, "--config", ".dependency-cruiser.cjs", "--output-type", "json"],
    { encoding: "utf8", maxBuffer: 1 << 28 },
  );
  const parsed = JSON.parse(done.stdout) as { modules: CruiseModule[] };
  const importers = new Map<string, Set<string>>();
  for (const mod of parsed.modules) {
    for (const dep of mod.dependencies) {
      const set = importers.get(dep.resolved) ?? new Set<string>();
      set.add(mod.source);
      importers.set(dep.resolved, set);
    }
  }
  return importers;
}

function reachedFrom(start: string[], importers: Map<string, Set<string>>): Set<string> {
  const seen = new Set<string>(start);
  const queue = [...start];
  while (queue.length > 0) {
    const next = queue.pop() as string;
    for (const parent of importers.get(next) ?? []) {
      if (!seen.has(parent)) {
        seen.add(parent);
        queue.push(parent);
      }
    }
  }
  return seen;
}

function selectTsSpecs(changed: string[]): string[] {
  const specs = ["web", "electron"].flatMap((root) =>
    walk(root, (path) => path.endsWith(".spec.ts")),
  );
  const touched = changed.filter((path) => TS_ROOTS.some((root) => path.startsWith(`${root}/`)));
  if (touched.length === 0) {
    return [];
  }
  const reached = reachedFrom(touched, tsReverseGraph());
  return specs.filter((spec) => reached.has(spec)).sort();
}

const IMPORT_FROM = /^[ \t]*from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n]*)/gm;
const IMPORT_PLAIN = /^[ \t]*import[ \t]+([\w., \t]+)/gm;

function candidatesFor(dotted: string): string[] {
  const parts = dotted.split(".").filter((part) => part !== "");
  const found: string[] = [];
  for (const root of PY_SEARCH_ROOTS) {
    for (let upto = 1; upto <= parts.length; upto += 1) {
      const base = posix.join(root, ...parts.slice(0, upto));
      found.push(`${base}.py`, posix.join(base, "__init__.py"));
    }
  }
  return found.filter((path) => existsSync(path));
}

function relativeBase(file: string, dots: number): string {
  let dir = posix.dirname(file);
  for (let step = 1; step < dots; step += 1) {
    dir = posix.dirname(dir);
  }
  return dir;
}

function relativeCandidates(file: string, dots: number, module: string, names: string[]): string[] {
  const dir = relativeBase(file, dots);
  const modulePath = posix.join(dir, ...module.split(".").filter((part) => part !== ""));
  const paths = [`${modulePath}.py`, posix.join(modulePath, "__init__.py")];
  for (const name of names) {
    paths.push(`${posix.join(modulePath, name)}.py`);
  }
  return paths.filter((path) => existsSync(path));
}

function localImports(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const found = new Set<string>();
  for (const match of text.matchAll(IMPORT_FROM)) {
    const dots = match[1].length;
    const module = match[2];
    const names = match[3]
      .replace(/[()]/g, " ")
      .split(/[,\s]+/)
      .filter((name) => /^\w+$/.test(name) && name !== "as");
    if (dots > 0) {
      relativeCandidates(file, dots, module, names).forEach((path) => found.add(path));
    } else {
      candidatesFor(module).forEach((path) => found.add(path));
      for (const name of names) {
        candidatesFor(`${module}.${name}`).forEach((path) => found.add(path));
      }
    }
  }
  for (const match of text.matchAll(IMPORT_PLAIN)) {
    for (const item of match[1].split(",")) {
      const dotted = item.trim().split(/\s+/)[0];
      if (dotted) {
        candidatesFor(dotted).forEach((path) => found.add(path));
      }
    }
  }
  found.delete(file);
  return [...found];
}

function pyClosure(entry: string, cache: Map<string, string[]>): Set<string> {
  const seen = new Set<string>([entry]);
  const queue = [entry];
  while (queue.length > 0) {
    const next = queue.pop() as string;
    if (!cache.has(next)) {
      cache.set(next, localImports(next));
    }
    for (const dep of cache.get(next) as string[]) {
      if (!seen.has(dep)) {
        seen.add(dep);
        queue.push(dep);
      }
    }
  }
  return seen;
}

function isTest(path: string): boolean {
  return /\/test_[^/]*\.py$/.test(path);
}

function selectPyTests(changed: string[]): string[] {
  const touched = changed.filter((path) => path.endsWith(".py") || path.startsWith("tests/"));
  const relevant = touched.filter((path) => isProduct(path) || path.startsWith("tests/"));
  if (relevant.length === 0) {
    return [];
  }
  const tests = walk("tests", isTest).sort();
  const sharedChanged = relevant.some(
    (path) =>
      path === "tests/conftest.py" ||
      (path.startsWith("tests/") && !isTest(path) && !path.endsWith(".py")),
  );
  if (sharedChanged) {
    return tests;
  }
  const cache = new Map<string, string[]>();
  return tests.filter((test) => {
    const closure = pyClosure(test, cache);
    return relevant.some((path) => closure.has(path));
  });
}

function selectGates(changed: string[]): string[] {
  const inScope = changed.filter(isProduct);
  return gateIndex
    .filter((entry) =>
      entry.drives === undefined
        ? inScope.length > 0
        : inScope.some((path) => entry.drives?.some((prefix) => path.startsWith(prefix))),
    )
    .map((entry) => entry.name);
}

function run(command: string, args: string[]): boolean {
  console.log(`$ ${[command, ...args].join(" ")}`);
  return spawnSync(command, args, { stdio: "inherit" }).status === 0;
}

function main(): number {
  process.chdir(git(["rev-parse", "--show-toplevel"])[0]);
  const changed = changedFiles(argumentOf("--base") ?? "HEAD");
  const tsSpecs = selectTsSpecs(changed);
  const pyTests = selectPyTests(changed);
  const gates = selectGates(changed);
  console.log("specs:");
  [...tsSpecs, ...pyTests].forEach((path) => console.log(`  ${path}`));
  console.log("gates:");
  gates.forEach((name) => console.log(`  ${name}`));
  if (!process.argv.includes("--run")) {
    return 0;
  }
  let ok = true;
  if (tsSpecs.length > 0) {
    ok = run("npx", ["tsx", "--test", ...tsSpecs]) && ok;
  }
  if (pyTests.length > 0) {
    const project = ["run", "--project", "../substrate", "python", "-m", "pytest"];
    ok = run("uv", [...project, ...pyTests, "-q"]) && ok;
  }
  if (gates.length > 0) {
    ok = run("npx", ["tsx", "harness/run_gates.ts", "--names", gates.join(",")]) && ok;
  }
  return ok ? 0 : 1;
}

process.exit(main());
