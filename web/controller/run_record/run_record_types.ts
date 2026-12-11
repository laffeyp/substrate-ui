// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { TaskStatusValue } from "../../vocabulary/statuses.gen";

/** ACK shape POST /api/session returns; only fields the controller reads. */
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

/** One bash background task, as the daemon describes it (UI sprint 105). */
export interface BackgroundTaskRow {
  task_id: string;
  command: string;
  status: TaskStatusValue;  // generated from the kernel (UI sprint 107)
  exit: number | null;
  runtime_s: number;
  stopped_because: string | null;
}

/** UI sprint 182 — one run a session started (kernel K330, GET /api/session/<id>/runs). */
export interface RunSessionRow {
  session_id: string;
  role: string;
  record_root: string;
  driven: boolean;  // the topology, not a person, writes the session's next message
}

export interface RunRow {
  run_id: string;
  topology: string;
  sessions: RunSessionRow[];
  running: boolean;
  outcome: string | null;  // set once the run ended
}
