// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { cpSync } from "node:fs";

export function copyPersonState(source: string, target: string): void {
  cpSync(source, target, {
    recursive: true,
    filter: (path) => !path.endsWith("daemon.sock"),
  });
}
