// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { scratchDir } from "./scratch_folders";

type RepositoryFiles = Record<string, string | Buffer>;

interface RepositoryOptions {
  branch?: string;
  files?: RepositoryFiles;
  commit?: boolean;
  uncommitted?: RepositoryFiles;
}

export function git(repository: string, ...args: string[]): string {
  return execFileSync("git", ["-C", repository, ...args], { encoding: "utf8" });
}

function writeFiles(repository: string, files: RepositoryFiles): void {
  for (const [relative, content] of Object.entries(files)) {
    const target = join(repository, relative);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}

export function initRepository(repository: string, branch = "main"): void {
  mkdirSync(repository, { recursive: true });
  git(repository, "init", "-q", "-b", branch);
  git(repository, "config", "user.email", "gate@example.invalid");
  git(repository, "config", "user.name", "gate");
}

export function commitAll(repository: string, message = "base"): void {
  git(repository, "add", "-A");
  git(repository, "commit", "-q", "-m", message);
}

export function scratchRepository(name: string, options: RepositoryOptions = {}): string {
  const repository = realpathSync(scratchDir(`${name}-`));
  initRepository(repository, options.branch);
  writeFiles(repository, options.files ?? {});
  if (options.commit ?? true) commitAll(repository);
  writeFiles(repository, options.uncommitted ?? {});
  return repository;
}

export const gitOutput = (...args: string[]): string =>
  (spawnSync("git", args, { encoding: "utf8" }).stdout || "").trim();
