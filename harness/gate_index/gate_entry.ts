// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// An entry of the gate index: what a gate is called, the file that runs it, and the sets it runs
// in.

export type GateKind = "gate" | "flow" | "measurement" | "node";

export interface GateEntry {
  name: string;
  path: string;
  kind: GateKind;
  sets: string[];
  env?: Record<string, string>;
  args?: string[];
  drives?: string[];
  desktop?: boolean;
}
