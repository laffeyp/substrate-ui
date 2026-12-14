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

const RUN_STAMP = new Date().toISOString().replace(/[:.]/g, "-");
export function shakeoutOutDir(): string {
  return process.env.SHAKEOUT_OUT_DIR || join(tmpdir(), `substrate-shakeout-${RUN_STAMP}`);
}
