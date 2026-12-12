// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The session's background tasks, runs and delegate children: polled reads, and the stops.

import type { BackgroundTaskRow, RunRow } from "./run_record_types";
import { TaskStatus } from "../../vocabulary/statuses.gen";
import { Signal } from "../../vocabulary/signals.gen";
import type { SessionWorkHost } from "../host";

export class RunListing {
  /** The refresh timer that runs while a background task is running. */
  private tasksTimer: ReturnType<typeof setTimeout> | null = null;
  private runsTimer: ReturnType<typeof setTimeout> | null = null;
  // The delegate children this pane has announced.
  private readonly childrenSeen = new Set<string>();
  private childrenTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(private readonly host: SessionWorkHost) {}

  /** Forget the session's delegate children, for a pane that moves to another session. */
  resetChildren(): void {
    this.childrenSeen.clear();
    if (this.childrenTimer) {
      clearTimeout(this.childrenTimer);
      this.childrenTimer = null;
    }
  }

  /** Stop every poll, for a pane that is dropped. A read in flight arms none when it returns. */
  dispose(): void {
    this.disposed = true;
    this.resetChildren();
    if (this.tasksTimer) {
      clearTimeout(this.tasksTimer);
      this.tasksTimer = null;
    }
    if (this.runsTimer) {
      clearTimeout(this.runsTimer);
      this.runsTimer = null;
    }
  }

  /** Reload this session's background tasks; keep polling every 3 s while any runs. */
  async refreshTasks(): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.host.client.fetchJson<{ tasks: BackgroundTaskRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/tasks`,
    );
    if (this.disposed || !result.ok || this.host.snapshot().sessionId !== sessionId) return;
    const tasks = result.data?.tasks ?? [];
    this.host.patch({ backgroundTasks: tasks });
    if (this.tasksTimer) {
      clearTimeout(this.tasksTimer);
      this.tasksTimer = null;
    }
    if (tasks.some((t) => t.status === TaskStatus.RUNNING)) {
      this.tasksTimer = setTimeout(() => {
        this.tasksTimer = null;
        void this.refreshTasks();
      }, 3000);
    }
  }

  /** The runs this session started, as the server's run table holds them. While one
   *  runs, read again every 2 s, so the caller's rows show a run ending before the caller's model
   *  is told (which waits for the caller's next step). */
  async refreshRuns(): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.host.client.fetchJson<{ runs: RunRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/runs`,
    );
    if (this.disposed || !result.ok || this.host.snapshot().sessionId !== sessionId) return;
    const runs = result.data?.runs ?? [];
    this.host.patch({ runs });
    if (this.runsTimer) {
      clearTimeout(this.runsTimer);
      this.runsTimer = null;
    }
    if (runs.some((r) => r.running)) {
      this.runsTimer = setTimeout(() => {
        this.runsTimer = null;
        void this.refreshRuns();
      }, 2000);
    }
  }

  /** The session's delegate children. A child created at or after
   *  an open delegate call's record time is announced once, and the shell opens its pane. Read
   *  every 500 ms while a delegate call is open, and once more after it returns. */
  async refreshChildren(since?: number): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.host.client.fetchJson<{
      children: { session_id: string; driver: string; created_at: number }[];
    }>(`/api/session/${encodeURIComponent(sessionId)}/children`);
    if (this.disposed || !result.ok || this.host.snapshot().sessionId !== sessionId) return;
    const from = Math.min(since ?? Infinity, ...this.host.delegateCalls().values());
    for (const c of result.data?.children ?? []) {
      if (this.childrenSeen.has(c.session_id) || c.created_at < from) continue;
      this.childrenSeen.add(c.session_id);
      this.host.emit(Signal.DELEGATE_CHILD_STARTED, { session_id: c.session_id, driver: c.driver });
    }
    if (this.childrenTimer) {
      clearTimeout(this.childrenTimer);
      this.childrenTimer = null;
    }
    if (this.host.delegateCalls().size) {
      this.childrenTimer = setTimeout(() => {
        this.childrenTimer = null;
        void this.refreshChildren();
      }, 500);
    }
  }

  /** Stop a run this session started. Its session ends `caller_stop`. */
  async stopRun(runId: string): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.host.client.fetchJson<{ runs: RunRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/runs/${encodeURIComponent(runId)}/stop`,
      { method: "POST", body: {} },
    );
    if (!result.ok) {
      this.host.controlRow(`run ${runId}: ${String(result.detail)}`, false);
      return;
    }
    this.host.patch({ runs: result.data?.runs ?? this.host.snapshot().runs });
    this.host.emit(Signal.RUN_STOP_REQUESTED, { run_id: runId });
    void this.refreshRuns();
  }

  /** Stop one background task from the app; the model hears about it. */
  async stopTask(taskId: string): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    this.host.emit(Signal.TASK_STOP_REQUESTED, { session_id: sessionId, task_id: taskId });
    await this.host.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/tasks/${encodeURIComponent(taskId)}/stop`,
      { method: "POST" },
    );
    await this.refreshTasks();
  }
}
