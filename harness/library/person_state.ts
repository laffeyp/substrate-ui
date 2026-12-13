// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { cpSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function sourceStateFolder(environment: NodeJS.ProcessEnv): string {
  return environment.PROBE_STATE_SOURCE ?? join(homedir(), ".substrate");
}

export function copyPersonState(source: string, target: string): void {
  cpSync(source, target, {
    recursive: true,
    filter: (path) => !path.endsWith("daemon.sock"),
  });
}
