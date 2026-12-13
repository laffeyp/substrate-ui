// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as React from "react";
import { TaskStatus } from "../vocabulary/statuses.gen";
import { formatClock } from "./event_time";
import { controller, type PaneView, useSnapshot } from "./SessionBarLine";

/** UI sprint 105: one line per running bash background task, with a stop link (Claude Code's
 * /tasks). */
export function BackgroundTaskRows({
  paneId,
  view,
}: {
  paneId: number;
  view: PaneView;
}): React.ReactElement | null {
  const snap = useSnapshot(paneId);
  const running = (snap?.backgroundTasks ?? []).filter(
    (task) => task.status === TaskStatus.RUNNING,
  );
  if (!running.length) return null;
  return (
    <div
      data-vm-tasks={view === "panes" ? "terminal" : "reveal"}
      style={{
        flex: "none",
        padding: view === "panes" ? "0 22px 8px" : "0 26px 6px",
        fontSize: 11,
        lineHeight: 1.6,
        color: "#9aa0a8",
      }}
    >
      {running.map((task) => (
        <div key={task.task_id}>
          <span>
            task{" "}
            {`${task.task_id} · ${String(task.command).slice(0, 60)} · ${formatClock(task.runtime_s)}`}
          </span>{" "}
          ·{" "}
          <span
            data-vm-task-stop={task.task_id}
            onClick={() => {
              void controller(paneId)?.stopTask?.(task.task_id);
            }}
            style={{ color: "#c86464", cursor: "pointer" }}
          >
            stop
          </span>
        </div>
      ))}
    </div>
  );
}
