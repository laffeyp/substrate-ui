// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// scripts/checks/smallest_test_set.ts: the test files of the changed code files, those that import
// one and those that name one in quotes, since they read its text; --run runs them.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { gateIndex } from "../../harness/gate_index";

const PRODUCT_ROOTS = [
  "src/",
  "backend/",
  "topologies/",
  "command_line/",
  "harness/",
  "scripts/",
  "tests/support/",
  "tests/orchestration/support/",
];
const TS_ROOTS = ["src", "harness"];
const PY_SEARCH_ROOTS = [
  "",
  "tests",
  "tests/orchestration",
  "scripts/checks",
  "scripts/generate",
  "scripts/development",
  "scripts/release",
];
const PY_TREE_SCANS = [
  "tests/orchestration/session/test_trigger_names.py",
  "tests/orchestration/test_modules_import_alone.py",
  "tests/test_harness_embedded_python.py",
  "tests/test_harness_session_shapes_fixture.py",
  "tests/test_observation_tool.py",
  "tests/test_shell_scripts_name_real_modules.py",
  "tests/test_substrate_import_boundary.py",
];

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
  const tracked = git(["diff", "--name-only", "--no-renames", base]);
  const untracked = git(["ls-files", "--others", "--exclude-standard"]);
  return [...new Set([...tracked, ...untracked])].sort();
}

function isProduct(path: string): boolean {
  return !path.includes("/") || PRODUCT_ROOTS.some((root) => path.startsWith(root));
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

function tsDirectImporters(): Map<string, Set<string>> {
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

function selectTsSpecs(changed: string[]): string[] {
  const touched = changed.filter((path) => TS_ROOTS.some((root) => path.startsWith(`${root}/`)));
  if (touched.length === 0) {
    return [];
  }
  const importers = tsDirectImporters();
  const specs = new Set(touched.filter((path) => path.endsWith(".spec.ts")));
  for (const path of touched) {
    for (const importer of importers.get(path) ?? []) {
      if (importer.endsWith(".spec.ts")) {
        specs.add(importer);
      }
    }
  }
  return [...specs].filter((path) => existsSync(path)).sort();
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

function isTest(path: string): boolean {
  return /\/test_[^/]*\.py$/.test(path);
}

function testsOfChangedData(changed: string[]): string[] {
  const folders = new Set(
    changed
      .filter(
        (path) =>
          (path.startsWith("topologies/session/") || path.startsWith("backend/applications/")) &&
          !path.endsWith(".py"),
      )
      .map((path) =>
        path.startsWith("backend/applications/")
          ? "applications"
          : path.split("/")[2].replace(/^shipped_/, ""),
      ),
  );
  return [...folders].flatMap((folder) => [
    ...walk(`tests/orchestration/${folder}`, isTest),
    ...(folder === "language" ? walk("tests/language", isTest) : []),
  ]);
}

function testsOfChangedFixtures(changed: string[]): string[] {
  const folders = new Set(
    changed
      .map((path) => /^tests\/(?:.*\/)?fixtures\/([^/]+)\//.exec(path)?.[1])
      .filter((folder) => folder !== undefined),
  );
  if (folders.size === 0) {
    return [];
  }
  return walk("tests", isTest).filter((test) => {
    const text = readFileSync(test, "utf8");
    return text.includes("fixtures") && [...folders].some((folder) => text.includes(folder));
  });
}

function namesChangedFile(test: string, changedCode: string[]): boolean {
  const text = readFileSync(test, "utf8");
  return changedCode
    .filter((path) => !path.endsWith("__init__.py"))
    .some((path) => text.includes(`"${posix.basename(path)}"`) || text.includes(`"${path}"`));
}

function selectPyTests(changed: string[]): string[] {
  const changedTests = changed.filter((path) => path.startsWith("tests/") && isTest(path));
  const changedCode = changed.filter((path) => path.endsWith(".py") && isProduct(path));
  const tests = new Set(changedTests.filter((path) => existsSync(path)));
  if (changedCode.length > 0) {
    for (const test of walk("tests", isTest)) {
      const imports = localImports(test).some((path) => changedCode.includes(path));
      if (imports || namesChangedFile(test, changedCode)) {
        tests.add(test);
      }
    }
  }
  testsOfChangedData(changed).forEach((path) => tests.add(path));
  testsOfChangedFixtures(changed).forEach((path) => tests.add(path));
  if (changed.some((path) => path.endsWith(".py") || path.endsWith(".sh"))) {
    PY_TREE_SCANS.filter((path) => existsSync(path)).forEach((path) => tests.add(path));
  }
  return [...tests].sort();
}

function changesMoreThanImports(base: string, path: string): boolean {
  const diff = git(["diff", "-M", base, "--", path]);
  return diff.some(
    (line) =>
      /^[-+](?![-+])/.test(line) &&
      !/^[-+]\s*(import\b|export \{[^}]*\} from|\} from ["'])/.test(line) &&
      !/^[-+]\s*[\w\s,{}]*\} from ["']/.test(line) &&
      !/^[-+]\s*(\/\/|\*|\/\*)/.test(line),
  );
}

function isPartOf(path: string, gate: string): boolean {
  return path === gate || path.startsWith(gate.replace(/\.ts$/, "/"));
}

function selectGates(changed: string[], base: string): string[] {
  return gateIndex
    .filter((entry) =>
      changed.some((path) => isPartOf(path, entry.path) && changesMoreThanImports(base, path)),
    )
    .map((entry) => entry.name);
}

function run(command: string, args: string[]): boolean {
  console.log(`$ ${[command, ...args].join(" ")}`);
  return spawnSync(command, args, { stdio: "inherit" }).status === 0;
}

function main(): number {
  process.chdir(git(["rev-parse", "--show-toplevel"])[0]);
  const base = argumentOf("--base") ?? "HEAD";
  const changed = changedFiles(base);
  const tsSpecs = selectTsSpecs(changed);
  const pyTests = selectPyTests(changed);
  const gates = selectGates(changed, base);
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
    const project = ["run", "--project", ".", "python", "-m", "pytest"];
    ok = run("uv", [...project, ...pyTests, "-q"]) && ok;
  }
  if (gates.length > 0) {
    ok = run("npx", ["tsx", "harness/run_gates.ts", "--names", gates.join(",")]) && ok;
  }
  return ok ? 0 : 1;
}

process.exit(main());
