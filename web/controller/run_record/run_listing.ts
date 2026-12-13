// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The session's background tasks, runs and delegate children: polled reads, and the stops.

import type { BackgroundTaskRow, RunRow } from "./run_record_types";
import { TaskStatus } from "../../vocabulary/statuses.gen";
import { Signal } from "../../vocabulary/signals.gen";
import type { TranscriptPort } from "../record_view/record_types";
import type { PaneView, ViewStore } from "../pane_view";
import type { SubstrateClient } from "../../transport/substrate_client";

/** One poll's read: the one in flight, the session it asks for, and the one that follows it. */
interface PollRead {
  sessionId: string | null;
  current: Promise<void> | null;
  next: Promise<void> | null;
  since: number | undefined;
}

const idleRead = (): PollRead => ({ sessionId: null, current: null, next: null, since: undefined });

export class RunListing {
  private readonly tasksRead = idleRead();
  private readonly runsRead = idleRead();
  private readonly childrenRead = idleRead();
  /** The refresh timer that runs while a background task is running. */
  private tasksTimer: ReturnType<typeof setTimeout> | null = null;
  private runsTimer: ReturnType<typeof setTimeout> | null = null;
  // The delegate children this pane has announced.
  private readonly childrenSeen = new Set<string>();
  private childrenTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly port: TranscriptPort,
    private readonly delegateCalls: ReadonlyMap<string, number>,
  ) {}

  empty(): Pick<PaneView, "backgroundTasks" | "runs"> {
    return { backgroundTasks: [], runs: [] };
  }

  /** Forget the session's delegate children, for a pane that moves to another session. */
  reset(): Pick<PaneView, "backgroundTasks" | "runs"> {
    this.childrenSeen.clear();
    if (this.childrenTimer) {
      clearTimeout(this.childrenTimer);
      this.childrenTimer = null;
    }
    return this.empty();
  }

  /** Stop every poll, for a pane that is dropped. A read in flight arms none when it returns. */
  dispose(): void {
    this.disposed = true;
    this.reset();
    if (this.tasksTimer) {
      clearTimeout(this.tasksTimer);
      this.tasksTimer = null;
    }
    if (this.runsTimer) {
      clearTimeout(this.runsTimer);
      this.runsTimer = null;
    }
  }

  /** Ask for a poll's read. While one is unanswered for the same session, a call sends nothing and
   *  returns the one more read that runs when it ends; a call for another session reads at once. */
  private request(
    poll: PollRead,
    since: number | undefined,
    read: (sessionId: string, since: number | undefined) => Promise<void>,
  ): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return Promise.resolve();
    if (poll.current && poll.sessionId === sessionId) {
      if (since !== undefined) poll.since = Math.min(poll.since ?? since, since);
      if (!poll.next) {
        const followUp = (): Promise<void> | undefined => {
          if (poll.next !== next || this.disposed) return undefined;
          const queuedSince = poll.since;
          poll.next = null;
          poll.since = undefined;
          return this.request(poll, queuedSince, read);
        };
        const next: Promise<void> = poll.current.then(followUp, followUp);
        poll.next = next;
      }
      return poll.next;
    }
    poll.next = null;
    poll.since = undefined;
    poll.sessionId = sessionId;
    const current: Promise<void> = read(sessionId, since).finally(() => {
      if (poll.current !== current) return;
      poll.current = null;
      poll.sessionId = null;
    });
    poll.current = current;
    return current;
  }

  /** Reload this session's background tasks; keep polling every 3 s while any runs. */
  refreshTasks(): Promise<void> {
    return this.request(this.tasksRead, undefined, (sessionId) => this.readTasks(sessionId));
  }

  private async readTasks(sessionId: string): Promise<void> {
    const result = await this.client.fetchJson<{ tasks: BackgroundTaskRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/tasks`,
    );
    if (this.disposed || !result.ok || this.store.snapshot().sessionId !== sessionId) return;
    const tasks = result.data?.tasks ?? [];
    this.store.patch({ backgroundTasks: tasks });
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
  refreshRuns(): Promise<void> {
    return this.request(this.runsRead, undefined, (sessionId) => this.readRuns(sessionId));
  }

  private async readRuns(sessionId: string): Promise<void> {
    const result = await this.client.fetchJson<{ runs: RunRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/runs`,
    );
    if (this.disposed || !result.ok || this.store.snapshot().sessionId !== sessionId) return;
    const runs = result.data?.runs ?? [];
    this.store.patch({ runs });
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
  refreshChildren(since?: number): Promise<void> {
    return this.request(this.childrenRead, since, (sessionId, earliest) =>
      this.readChildren(sessionId, earliest),
    );
  }

  private async readChildren(sessionId: string, since: number | undefined): Promise<void> {
    const result = await this.client.fetchJson<{
      children: { session_id: string; driver: string; created_at: number }[];
    }>(`/api/session/${encodeURIComponent(sessionId)}/children`);
    if (this.disposed || !result.ok || this.store.snapshot().sessionId !== sessionId) return;
    const from = Math.min(since ?? Infinity, ...this.delegateCalls.values());
    for (const c of result.data?.children ?? []) {
      if (this.childrenSeen.has(c.session_id) || c.created_at < from) continue;
      this.childrenSeen.add(c.session_id);
      this.store.emit(Signal.DELEGATE_CHILD_STARTED, {
        session_id: c.session_id,
        driver: c.driver,
      });
    }
    if (this.childrenTimer) {
      clearTimeout(this.childrenTimer);
      this.childrenTimer = null;
    }
    if (this.delegateCalls.size) {
      this.childrenTimer = setTimeout(() => {
        this.childrenTimer = null;
        void this.refreshChildren();
      }, 500);
    }
  }

  /** Stop a run this session started. Its session ends `caller_stop`. */
  async stopRun(runId: string): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ runs: RunRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/runs/${encodeURIComponent(runId)}/stop`,
      { method: "POST", body: {} },
    );
    if (!result.ok) {
      this.port.appendNote(`run ${runId}: ${String(result.detail)}`, false);
      return;
    }
    this.store.patch({ runs: result.data?.runs ?? this.store.snapshot().runs });
    this.store.emit(Signal.RUN_STOP_REQUESTED, { run_id: runId });
    void this.refreshRuns();
  }

  /** Stop one background task from the app; the model hears about it. */
  async stopTask(taskId: string): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    this.store.emit(Signal.TASK_STOP_REQUESTED, { session_id: sessionId, task_id: taskId });
    await this.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/tasks/${encodeURIComponent(taskId)}/stop`,
      { method: "POST" },
    );
    await this.refreshTasks();
  }
}
