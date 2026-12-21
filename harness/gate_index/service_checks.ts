// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The checks that run without the app window, and the measurements beside them.

import type { GateEntry } from "./gate_entry";

export const serviceChecks: GateEntry[] = [
  {
    name: "connection_baselines",
    path: "harness/measurements/connection_baselines.ts",
    kind: "gate",
    sets: ["baselines"],
  },
  {
    name: "tasks_gate",
    path: "harness/shakeout/tasks_gate.ts",
    kind: "gate",
    sets: ["tasks"],
  },
  {
    name: "language_load",
    path: "harness/shakeout/language_load.ts",
    kind: "gate",
    sets: ["language-load"],
  },
  {
    name: "file_service_parity",
    path: "harness/file_service_parity.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "golden_master",
    path: "harness/golden_master.ts",
    kind: "gate",
    sets: [],
    args: ["--compare"],
  },
  {
    name: "measure_window",
    path: "harness/measurements/measure_window.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "screen_capture",
    path: "harness/pixel/screen_capture.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "screen_comparison",
    path: "harness/pixel/screen_comparison.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "pool_lanes",
    path: "harness/pool_lanes.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "pool_table",
    path: "harness/measurements/pool_table.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "quit_key_latency",
    desktop: true,
    path: "harness/measurements/quit_key_latency.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "replay_memory",
    path: "harness/measurements/replay_memory.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "request_deadlines",
    path: "harness/request_deadlines.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "search_worker_stall",
    path: "harness/search_worker_stall.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "search_worker_pool",
    path: "harness/search_worker_pool.ts",
    kind: "node",
    sets: [],
  },
];
