// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The gates of a session in the window: opened, resumed, named, split into panes, its controls and
// the places it starts from.

import type { GateEntry } from "./gate_entry";

export const sessionGates: GateEntry[] = [
  {
    name: "hidden_window",
    path: "harness/shakeout/hidden_window.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "run_c_1",
    path: "harness/run_flows.ts",
    kind: "flow",
    sets: ["electron"],
    env: { SHAKEOUT_AXIS: "C", SHAKEOUT_RUNS: "1" },
  },
  {
    name: "lifecycle_gates",
    path: "harness/shakeout/lifecycle_gates.ts",
    kind: "gate",
    sets: ["electron", "lifecycle"],
  },
  {
    name: "collapse_follows_bottom",
    path: "harness/shakeout/collapse_follows_bottom.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "transcript_follow",
    path: "harness/shakeout/transcript_follow.ts",
    kind: "gate",
    sets: ["electron", "scroll"],
  },
  {
    name: "resume_ended_session",
    path: "harness/shakeout/resume_ended_session.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "driver_chip_on_resume",
    path: "harness/shakeout/driver_chip_on_resume.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "resume_after_two_ends",
    path: "harness/shakeout/resume_after_two_ends.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "graph_model_lane_on_resume",
    path: "harness/shakeout/graph_model_lane_on_resume.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "one_top_bar",
    path: "harness/shakeout/one_top_bar.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "workspace_card",
    path: "harness/shakeout/workspace_card.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "no_default_model",
    path: "harness/shakeout/no_default_model.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "model_chip_indicator",
    path: "harness/shakeout/model_chip_indicator.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "tool_output_toggle",
    path: "harness/shakeout/tool_output_toggle.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "input_bar",
    path: "harness/shakeout/input_bar.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "length_tone_rows",
    path: "harness/shakeout/length_tone_rows.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "session_start_line",
    path: "harness/shakeout/session_start_line.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "activity_clock",
    path: "harness/shakeout/activity_clock.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "naming_sessions",
    path: "harness/shakeout/naming_sessions.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "split_returns_to_panes",
    path: "harness/shakeout/split_returns_to_panes.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "pane_grid",
    path: "harness/shakeout/pane_grid.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "transcript_root_kept",
    path: "harness/shakeout/transcript_root_kept.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "new_window",
    desktop: true,
    path: "harness/shakeout/new_window.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "ws_column_opens_down",
    path: "harness/shakeout/ws_column_opens_down.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "ws_input_caret",
    path: "harness/shakeout/ws_input_caret.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "model_down_drills",
    path: "harness/shakeout/model_down_drills.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "left_folds_parent",
    path: "harness/shakeout/left_folds_parent.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "left_folds_workspace",
    path: "harness/shakeout/left_folds_workspace.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "records_workspace_box",
    path: "harness/shakeout/records_workspace_box.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "git_workspace_label",
    path: "harness/shakeout/git_workspace_label.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "model_half_starts_session",
    path: "harness/shakeout/model_half_starts_session.ts",
    kind: "gate",
    sets: ["electron"],
  },
  {
    name: "choose_folder_starts_session",
    path: "harness/shakeout/choose_folder_starts_session.ts",
    kind: "gate",
    sets: ["electron"],
  },
];
