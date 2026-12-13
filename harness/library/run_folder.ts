// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const RUNS = join(__dirname, "..", "..", "runs", "packaged");

export function runFolder(label: string, suffix: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const folder = join(RUNS, `${label}-${stamp}-${suffix}`);
  mkdirSync(folder, { recursive: true });
  return folder;
}

/** Where one shakeout run writes its report and its server log: SHAKEOUT_OUT_DIR (release.sh sets
 * its own log dir), else one directory per run under the OS temp dir, never inside the repo
 * (lens audit F371). The server log lands here too (UI sprint 107). */
const RUN_STAMP = new Date().toISOString().replace(/[:.]/g, "-");
export function shakeoutOutDir(): string {
  return process.env.SHAKEOUT_OUT_DIR || join(tmpdir(), `substrate-shakeout-${RUN_STAMP}`);
}
