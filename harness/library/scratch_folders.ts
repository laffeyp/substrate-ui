// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// UI sprint 107: one fixture for every temp directory a gate makes. Each gate gives the app a fresh
// SUBSTRATE_HOME and profile (Meszaros, xUnit Test Patterns: Fresh Fixture) and removes them when
// the process exits (Fixture Teardown); before this, 16 of 18 call sites left their directory
// behind and $TMPDIR held 69 of them. SHAKEOUT_KEEP_SCRATCH=1 keeps them for a post-mortem.

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const made: string[] = [];

process.on("exit", () => {
  if (process.env.SHAKEOUT_KEEP_SCRATCH === "1") {
    for (const folder of made) process.stderr.write(`[scratch] kept ${folder}\n`);
    return;
  }
  for (const folder of made) {
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      /* a child still holds it open */
    }
  }
});

/** Keep `dir` past the process's exit (a failed gate's trace): the exit handler leaves it. */
export function keepScratch(dir: string): void {
  const index = made.indexOf(dir);
  if (index >= 0) made.splice(index, 1);
}

export function scratchDir(prefix: string): string {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  made.push(folder);
  return folder;
}

const repositoryScratchRoot = resolve(__dirname, "..", ".scratch");

export function repositoryScratchDir(prefix: string): string {
  mkdirSync(repositoryScratchRoot, { recursive: true });
  const folder = mkdtempSync(join(repositoryScratchRoot, prefix));
  made.push(folder);
  return folder;
}
