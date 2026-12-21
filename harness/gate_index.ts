// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/gate_index.ts: every gate, flow and measurement, and the sets they run in. A set runs in
// the order of this list.

import { editorGates } from "./gate_index/editor_gates";
import { flows } from "./gate_index/flows";
import type { GateEntry } from "./gate_index/gate_entry";
import { gatesByName } from "./gate_index/gates_by_name";
import { loadGates } from "./gate_index/load_gates";
import { serviceChecks } from "./gate_index/service_checks";
import { sessionGates } from "./gate_index/session_gates";
import { windowGates } from "./gate_index/window_gates";

export const gateIndex: GateEntry[] = [
  ...sessionGates,
  ...windowGates,
  ...editorGates,
  ...loadGates,
  ...serviceChecks,
  ...flows,
  ...gatesByName,
];

export const knownFailing: { gate: string; expiry: string }[] = [];
