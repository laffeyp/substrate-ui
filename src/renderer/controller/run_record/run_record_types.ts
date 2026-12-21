// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { TaskStatusValue } from "../../vocabulary/statuses.gen";

export interface OpenSessionAck {
  session_id: string;
  name?: string | null;
  bundle?: string | null;
  workspace?: string | null;
  workspace_shape?: string | null;
  driver_params?: Record<string, unknown> | null;
  length?: string | null;
  tone?: string | null;
  handoff?: string | null;
}

export interface BackgroundTaskRow {
  task_id: string;
  command: string;
  status: TaskStatusValue;
  exit: number | null;
  runtime_s: number;
  stopped_because: string | null;
}

export interface RunSessionRow {
  session_id: string;
  role: string;
  record_root: string;
  driven: boolean;
}

export interface RunRow {
  run_id: string;
  topology: string;
  sessions: RunSessionRow[];
  running: boolean;
  outcome: string | null;
}
