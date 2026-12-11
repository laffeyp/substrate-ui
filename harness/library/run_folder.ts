// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { mkdirSync } from "node:fs";
import { join } from "node:path";

const RUNS = join(__dirname, "..", "..", "runs", "packaged");

export function runFolder(label: string, suffix: string): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\..*/, "")
    .replace("T", "-");
  const folder = join(RUNS, `${label}-${stamp}-${suffix}`);
  mkdirSync(folder, { recursive: true });
  return folder;
}
