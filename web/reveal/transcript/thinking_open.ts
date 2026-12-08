// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

export interface RowOverride {
  gen: number;
  open: boolean;
}

export function rowOpen(override: boolean | undefined, globalOpen: boolean): boolean {
  return override ?? globalOpen;
}

export function liveOverride(entry: RowOverride | undefined, gen: number): boolean | undefined {
  return entry !== undefined && entry.gen === gen ? entry.open : undefined;
}
