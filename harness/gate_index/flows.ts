// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The flows a shakeout run walks.

import type { GateEntry } from "./gate_entry";

export const flows: GateEntry[] = [
  {
    name: "cold_boot",
    path: "harness/flows/cold_boot.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "chat_one_turn",
    path: "harness/flows/chat_one_turn.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "slash_router",
    path: "harness/shakeout/slash_router.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "bundle_picked",
    path: "harness/flows/bundle_picked.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "attach_existing",
    path: "harness/flows/attach_existing.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "refused_turn",
    path: "harness/flows/refused_turn.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "refused_open",
    path: "harness/flows/refused_open.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "stream_reconnect",
    path: "harness/shakeout/stream_reconnect.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "cli_discovery",
    path: "harness/flows/command_line_discovery.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "cli_version_picker",
    path: "harness/flows/command_line_version_picker.ts",
    kind: "flow",
    sets: ["flows"],
  },
  {
    name: "electron_smoke",
    path: "harness/flows/electron_smoke.ts",
    kind: "flow",
    sets: ["flows-electron"],
  },
  {
    name: "electron_menu",
    path: "harness/flows/electron_menu.ts",
    kind: "flow",
    sets: ["flows-electron"],
  },
  {
    name: "electron_deeplink",
    path: "harness/flows/electron_deeplink.ts",
    kind: "flow",
    sets: ["flows-electron"],
  },
];
