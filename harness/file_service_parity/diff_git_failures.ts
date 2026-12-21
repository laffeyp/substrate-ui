// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A diff when git is missing, when it outlasts its deadline, and when the read is cancelled, which
// kills the git it started. The first two are compared with the daemon's own functions, run in
// Python with the same PATH or a shortened time limit.

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { readDiff } from "../../src/service_host/git";
import { scratchDir } from "../library/scratch_folders";
import { diffRepoWorkspace } from "./diff_workspaces";
import { hash, row, checks } from "./report";
import { newService, rawLink, until } from "./service_links";
import type { Fixture } from "./workspaces";

const PYTHON_DIFF = [
  "import json, subprocess, sys",
  "from pathlib import Path",
  "from backend.workspace import git",
  "real = subprocess.run",
  "timeout = float(sys.argv[3])",
  "if timeout > 0: git.subprocess.run = lambda *a, **k: real(*a, **{**k, 'timeout': timeout})",
  "root, rel = Path(sys.argv[1]), sys.argv[2]",
  "print(json.dumps(git.workspace_hunks(root, rel) if rel else git.workspace_diff(root)))",
].join("\n");

function daemonFunction(root: string, rel: string, env: NodeJS.ProcessEnv, timeout = 0): string {
  const done = spawnSync(
    "uv",
    ["run", "--project", "../substrate", "python", "-c", PYTHON_DIFF, root, rel, String(timeout)],
    { cwd: join(__dirname, "..", ".."), env, encoding: "utf8" },
  );
  if (done.status !== 0)
    throw new Error(`the daemon's function failed: ${done.stderr.slice(-400)}`);
  return JSON.stringify(JSON.parse(done.stdout.trim().split("\n").pop() ?? ""));
}

async function hostFunction(
  root: string,
  rel: string,
  path: string,
  deadlineMs?: number,
): Promise<{ text: string; report: string }> {
  const before = process.env.PATH;
  process.env.PATH = path;
  try {
    const done = await readDiff(
      await fs.promises.realpath(root),
      rel,
      "s_x",
      new AbortController().signal,
      deadlineMs,
    );
    return {
      text: done === null ? "null" : JSON.stringify(JSON.parse(done.body)),
      report: JSON.stringify(done?.report ?? null),
    };
  } finally {
    process.env.PATH = before;
  }
}

const pidAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

interface FailureWorld {
  fixture: Fixture;
  empty: string;
  uvPath: string;
  slow: string;
  pidFile: string;
}

export function failureWorld(): FailureWorld {
  const base = scratchDir("fsp-git-fail-");
  const fixture = diffRepoWorkspace(join(base, "repo"));
  const [empty, uvPath, slow] = [
    join(base, "empty-path"),
    join(base, "uv-path"),
    join(base, "slow-path"),
  ];
  for (const dir of [empty, uvPath, slow]) mkdirSync(dir);
  symlinkSync(
    spawnSync("sh", ["-c", "command -v uv"], { encoding: "utf8" }).stdout.trim(),
    join(uvPath, "uv"),
  );
  const pidFile = join(base, "git.pid");
  writeFileSync(join(slow, "git"), `#!/bin/sh\necho $$ >> '${pidFile}'\nexec sleep 30\n`, {
    mode: 0o755,
  });
  return { fixture, empty, uvPath, slow, pidFile };
}

const pythonEnv = (path: string): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: path,
  VIRTUAL_ENV: "",
});
const pidsOf = (file: string): number[] =>
  fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map(Number);

export async function caseGitMissingAndSlow(world: FailureWorld): Promise<void> {
  const { fixture, empty, uvPath, slow } = world;
  const slowPath = `${slow}:${process.env.PATH ?? ""}`;
  for (const rel of ["", "src/app.py"]) {
    const label = rel === "" ? "the whole workspace" : rel;
    const gone = await hostFunction(fixture.ws, rel, empty);
    const goneWant = daemonFunction(fixture.ws, rel, pythonEnv(`${uvPath}:${empty}`));
    checks.check(
      `diff, git missing, ${label}: the answer is the daemon's, a base of none with nothing changed (its Python run with no git on PATH)`,
      gone.text === goneWant && gone.text.includes('"base":"none"'),
      gone.text.slice(0, 160),
    );
    row("diff", `git missing: ${label}`, hash(goneWant), hash(gone.text));
    const began = Date.now();
    const late = await hostFunction(fixture.ws, rel, slowPath, 300);
    const lateWant = daemonFunction(fixture.ws, rel, pythonEnv(slowPath), 0.3);
    checks.check(
      `diff, git past its deadline, ${label}: the answer is the daemon's with its deadline shortened to 300 ms, and the host gave up within 5 s`,
      late.text === lateWant && Date.now() - began < 5_000 + 20_000,
      late.text.slice(0, 120),
    );
    row("diff", `git past its deadline: ${label}`, hash(lateWant), hash(late.text));
  }
  await sleep(200);
  const started = pidsOf(world.pidFile);
  checks.check(
    "diff, git past its deadline: every git it started was killed",
    started.length > 0 && started.every((pid) => !pidAlive(pid)),
    JSON.stringify(started.map((pid) => [pid, pidAlive(pid)])),
  );
}

export async function caseGitCancel(world: FailureWorld): Promise<void> {
  fs.rmSync(world.pidFile);
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const before = process.env.PATH;
  process.env.PATH = `${world.slow}:${before ?? ""}`;
  const heard: string[] = [];
  const id = "cancel1";
  link.port.on("message", (m: { id?: string; ev?: string }) => {
    if (m.id === id) heard.push(String(m.ev));
  });
  link.port.postMessage({
    op: "read",
    id,
    route: "diff",
    session: "s_x",
    root: world.fixture.ws,
    query: "",
  });
  await until(
    () => fs.existsSync(world.pidFile) && fs.readFileSync(world.pidFile, "utf8").trim() !== "",
    "the read started git",
  );
  const pids = pidsOf(world.pidFile);
  link.port.postMessage({ op: "cancel", id });
  await sleep(400);
  process.env.PATH = before;
  checks.check(
    "diff, a cancelled read: the git it started is killed, no answer is sent and no tag is reported",
    pids.length === 1 &&
      pids.every((pid) => !pidAlive(pid)) &&
      heard.length === 0 &&
      svc.reports.length === 0,
    `${JSON.stringify(pids.map((pid) => [pid, pidAlive(pid)]))} heard ${JSON.stringify(heard)} reports ${svc.reports.length}`,
  );
  checks.check(
    "diff, a cancelled read: no git is started after the cancel",
    pidsOf(world.pidFile).length === 1,
  );
  link.close();
}
