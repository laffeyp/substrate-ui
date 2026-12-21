// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The gates, checks and measurements a person starts by name. Two stand in a set as well.

import type { GateEntry } from "./gate_entry";

export const gatesByName: GateEntry[] = [
  {
    name: "attachments_by_reference_live",
    path: "harness/shakeout/attachments_by_reference_live.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "editor_colours_seen",
    path: "harness/measurements/editor_colours_seen.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "editor_open_frames",
    path: "harness/measurements/editor_open_frames.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "fold_frame_profile",
    path: "harness/shakeout/fold_frame_profile.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "image_chip_claude",
    path: "harness/shakeout/image_chip_claude.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "long_session_open",
    path: "harness/shakeout/long_session_open.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "message_refused_order",
    path: "harness/shakeout/message_refused_order.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "narrow_text",
    path: "harness/shakeout/narrow_text.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "packaged_app_smoke",
    path: "harness/shakeout/packaged_app_smoke.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "renderer_crash_recovery",
    path: "harness/shakeout/renderer_crash_recovery.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "reply_code_claude",
    path: "harness/shakeout/reply_code_claude.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "run_flows",
    path: "harness/run_flows.ts",
    kind: "flow",
    sets: [],
  },
  {
    name: "sent_message_chips",
    path: "harness/shakeout/sent_message_chips.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "session_hunks",
    path: "harness/shakeout/session_hunks.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "tool_delegate_many",
    path: "harness/shakeout/tool_delegate_many.ts",
    kind: "flow",
    sets: [],
  },
  {
    name: "tool_output_claude",
    path: "harness/shakeout/tool_output_claude.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "tools_index",
    path: "harness/shakeout/tools_index.ts",
    kind: "flow",
    sets: ["flows-tools"],
  },
  {
    name: "trace_inherit",
    path: "harness/shakeout/trace_inherit.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "transcript_spacing",
    path: "harness/shakeout/transcript_spacing.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "two_installs",
    desktop: true,
    path: "harness/shakeout/two_installs.ts",
    kind: "gate",
    sets: [],
  },
  {
    name: "type_metrics",
    path: "harness/shakeout/type_metrics.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "startup_timing",
    desktop: true,
    path: "harness/startup_timing.ts",
    kind: "measurement",
    sets: [],
  },
  {
    name: "test_server_address",
    path: "harness/test_server_address.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "vm_smoke",
    path: "harness/vm_smoke.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "window_host_requests",
    path: "harness/window_host_requests.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "window_host_connection_reuse",
    path: "harness/window_host_connection_reuse.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "window_host_parsing_and_paths",
    path: "harness/window_host_parsing_and_paths.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "main_import_clean",
    path: "harness/gates/electron_main/main_import_clean.ts",
    kind: "node",
    sets: [],
  },
  {
    name: "menu_commands_agree",
    path: "harness/gates/electron_main/menu_commands_agree.ts",
    kind: "node",
    sets: [],
  },
];
