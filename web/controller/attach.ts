// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The session's life on the wire: open, attach a session or a record, end, and the stream's close.

import { SessionStatus } from "../vocabulary/statuses.gen";
import {
  PaneDrawnConnection,
  RecordOpenedHow,
  RecordOpenedOutcome,
  Signal,
} from "../vocabulary/signals.gen";
import type { PaneView, ViewStore } from "./pane_view";
import type { SubstrateClient } from "../transport/substrate_client";
import type { KernelProjections } from "./projections/kernel_projections";
import type { RecordView } from "./record_view/record_view";
import type { StreamFold } from "./stream_fold";
import type { RunListing } from "./run_record/run_listing";
import type { OpenSessionAck } from "./run_record/run_record_types";

export interface RunResets {
  resetRun(nextSessionId: string | null, own: Partial<PaneView>): void;
  redrawRecord(sessionId: string): void;
}

export interface OpenSessionRequest {
  driver?: string;
  driverParams?: Record<string, unknown>;
  workspace?: string;
  workspaceShape?: string;
  bundle?: string;
  tools?: string[];
  name?: string;
  isolate?: boolean;
  length?: string;
  tone?: string;
}

export class Attach {
  private request = 0;
  private disposed = false;

  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly resets: RunResets,
    private readonly fold: StreamFold,
    private readonly recordView: RecordView,
    private readonly listing: RunListing,
    private readonly projections: KernelProjections,
  ) {}

  reset(): Pick<PaneView, "viewOnly"> {
    return { viewOnly: null };
  }

  empty(): Pick<
    PaneView,
    "sessionId" | "workspacePath" | "workspaceShape" | "viewOnly" | "lastError"
  > {
    return {
      ...this.reset(),
      sessionId: null,
      workspacePath: null,
      workspaceShape: null,
      lastError: null,
    };
  }

  dispose(): void {
    this.disposed = true;
  }

  async openSession(request: OpenSessionRequest = {}): Promise<void> {
    if (this.store.snapshot().sessionId) return;
    const driver = request.driver ?? this.store.snapshot().driver;
    if (!driver) return;
    const body: Record<string, unknown> = { driver };
    const chosenVersion = this.store.snapshot().driverVersion[driver];
    const params: Record<string, unknown> = { ...(request.driverParams ?? {}) };
    if (chosenVersion && params.driver_version == null) {
      params.driver_version = chosenVersion;
    }
    if (this.store.snapshot().think !== null && params.think == null)
      params.think = this.store.snapshot().think;
    if (this.store.snapshot().reasoningEffort !== null && params.reasoning_effort == null)
      params.reasoning_effort = this.store.snapshot().reasoningEffort;
    if (Object.keys(params).length > 0) body.driver_params = params;
    const workspace = request.workspace ?? this.store.snapshot().workspacePath ?? undefined;
    if (workspace) body.workspace = workspace;
    if (request.workspaceShape) body.workspace_shape = request.workspaceShape;
    const bundle = request.bundle ?? this.store.snapshot().bundleSlug;
    if (bundle) body.bundle = bundle;
    const length = request.length ?? this.store.snapshot().length;
    if (length) body.length = length;
    const tone = request.tone ?? this.store.snapshot().tone;
    if (tone) body.tone = tone;
    if (this.store.snapshot().handoff) body.handoff = this.store.snapshot().handoff;
    if (request.tools) body.tools = request.tools;
    const name = request.name ?? this.store.snapshot().sessionName;
    if (name) body.name = name;
    if (request.isolate) body.isolate = request.isolate;
    this.store.patch({ connection: PaneDrawnConnection.CONNECTING, lastError: null, driver });
    this.store.emit(Signal.SESSION_OPEN_REQUESTED, {
      driver,
      workspace: request.workspace ?? null,
      bundle: request.bundle ?? null,
    });
    const result = await this.client.fetchJson<OpenSessionAck>("/api/session", {
      method: "POST",
      body,
    });
    if (!result.ok) {
      this.store.patch({
        connection: PaneDrawnConnection.CLOSED,
        lastError: `session_open: ${result.detail}`,
      });
      this.store.emit(Signal.SESSION_OPEN_REFUSED, {
        failure_class: result.failureClass,
        detail: result.detail,
      });
      return;
    }
    const ack = result.data;
    this.request += 1;
    const carryOver = this.store.snapshot().transcript.filter((row) => row.kind === "AuthPrompt");
    this.resets.resetRun(ack.session_id, {
      sessionId: ack.session_id,
      sessionName: ack.name ?? null,
      driver,
      bundleSlug: ack.bundle ?? null,
      workspacePath: ack.workspace ?? null,
      workspaceShape: ack.workspace_shape ?? null,
      transcript: carryOver,
      think: typeof ack.driver_params?.think === "boolean" ? ack.driver_params.think : null,
      reasoningEffort:
        typeof ack.driver_params?.reasoning_effort === "string"
          ? ack.driver_params.reasoning_effort
          : null,
    });
    this.fold.attachStream(ack.session_id);
    this.store.emit(Signal.SESSION_OPEN_ACKED, {
      session_id: ack.session_id,
      name: ack.name ?? null,
      driver,
    });
  }

  async attachRun(recordRoot: string, topology: string, runId: string): Promise<void> {
    await this.attachRecordRoot(recordRoot, RecordOpenedHow.RUN);
    this.store.patch({
      viewOnly: `view only: the ${topology} writes this session's messages`,
      sessionName: `${topology} ${runId}`,
      workspacePath: null,
      workspaceShape: null,
    });
  }

  async attachRecordRoot(recordRoot: string, how: RecordOpenedHow): Promise<void> {
    this.request += 1;
    this.fold.closeStream();
    this.resets.resetRun(null, {
      sessionId: null,
      sessionName: recordRoot,
      connection: PaneDrawnConnection.CONNECTING,
    });
    this.store.emit(Signal.CHILD_RECORD_ATTACH_REQUESTED, { record_root: recordRoot });
    let opened = false;
    const decide = (outcome: RecordOpenedOutcome) => {
      if (opened) return;
      opened = true;
      const paneId = this.store.paneId;
      if (paneId !== null) this.store.emit(Signal.RECORD_OPENED, { pane_id: paneId, how, outcome });
    };
    this.fold.bindStream(
      this.client.streamRecordByPath(recordRoot, -1, {
        onOpen: () => {
          this.store.patch({ connection: PaneDrawnConnection.CONNECTED });
          this.store.emit(Signal.STREAM_ATTACHED, { record_root: recordRoot });
          decide(RecordOpenedOutcome.ATTACHED);
        },
        onEnvelope: (env) => this.fold.handleEnvelope(recordRoot, env),
        onClose: () => {
          this.store.patch({ connection: PaneDrawnConnection.CLOSED });
          this.store.emit(Signal.STREAM_CLOSED, { record_root: recordRoot });
          decide(RecordOpenedOutcome.REFUSED);
        },
        onError: () => {
          this.store.patch({ connection: PaneDrawnConnection.RECONNECTING });
          this.store.emit(Signal.STREAM_RECONNECTING, { record_root: recordRoot });
          decide(RecordOpenedOutcome.REFUSED);
        },
      }),
    );
  }

  async openRecord(sessionId: string): Promise<void> {
    return this.attachExisting(sessionId);
  }

  async attachExisting(sessionId: string): Promise<void> {
    if (!sessionId) return;
    this.store.emit(Signal.SESSION_ATTACH_STARTED, { session_id: sessionId });
    const request = ++this.request;
    const held = this.store.snapshot().sessionId;
    const leaving = held !== null && held !== sessionId;
    if (leaving) {
      this.fold.closeStream();
      this.store.patch(this.recordView.emptyDrawn());
    }
    const result = await this.client.fetchJson<{
      session_id: string;
      name?: string | null;
      driver?: string | null;
      workspace?: string | null;
      workspace_shape?: string | null;
      bundle?: string | null;
      status?: string | null;
      length?: string | null;
      tone?: string | null;
      handoff?: string | null;
      language?: boolean;
      driver_params?: Record<string, unknown> | null;
      next_turn_index?: number;
    }>(`/api/session/${encodeURIComponent(sessionId)}`);
    if (request !== this.request) return;
    if (!result.ok) {
      this.store.patch({ lastError: `attach: ${result.detail}` });
      if (leaving && this.store.snapshot().sessionId === held) {
        this.resets.redrawRecord(held);
        this.fold.attachStream(held);
      }
      return;
    }
    const manifest = result.data;
    this.resets.resetRun(manifest.session_id, {
      sessionId: manifest.session_id,
      sessionName: manifest.name ?? null,
      driver: manifest.driver ?? this.store.snapshot().driver,
      bundleSlug: manifest.bundle ?? null,
      length: manifest.length ?? null,
      tone: manifest.tone ?? null,
      handoff: manifest.handoff ?? null,
      think:
        typeof manifest.driver_params?.think === "boolean" ? manifest.driver_params.think : null,
      reasoningEffort:
        typeof manifest.driver_params?.reasoning_effort === "string"
          ? manifest.driver_params.reasoning_effort
          : null,
      languageEnabled: manifest.language ?? true,
      workspacePath: manifest.workspace ?? null,
      workspaceShape: manifest.workspace_shape ?? null,
      recordTurnIndex: typeof manifest.next_turn_index === "number" ? manifest.next_turn_index : 0,
      turnFailure:
        manifest.status && manifest.status !== SessionStatus.RUNNING
          ? {
              detail:
                manifest.status === SessionStatus.INTERRUPTED
                  ? "the app stopped during this turn; a message continues the session"
                  : `the turn ended without parking (session ${manifest.status})`,
              atT: Date.now() / 1000,
            }
          : null,
    });
    this.fold.attachStream(manifest.session_id);
    void this.listing.refreshRuns();
    this.projections.loadTopologyGraph(manifest.session_id).catch(() => undefined);
    this.projections.refreshLanguage();
  }

  async endSession(reason: string = "user_exit"): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    this.store.emit(Signal.SESSION_END_REQUESTED, { session_id: sessionId, reason });
    const result = await this.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/end`,
      { method: "POST", body: { source: reason } },
    );
    if (!result.ok) {
      this.store.patch({ lastError: `session_end: ${result.detail}` });
      this.forceClose(reason);
      return;
    }
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline && !this.disposed) {
      if (this.store.snapshot().endedReason != null) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    this.forceClose(reason);
  }

  private closeStreamOnEnd(reason: string): void {
    const sessionId = this.store.snapshot().sessionId;
    const hadStream = this.fold.closeStream();
    this.fold.cancelReconnect();
    this.recordView.markEnded(reason);
    this.store.patch({ connection: PaneDrawnConnection.CLOSED });
    if (hadStream && sessionId) this.store.emit(Signal.STREAM_CLOSED, { session_id: sessionId });
  }

  private forceClose(reason: string): void {
    this.closeStreamOnEnd(reason);
    this.store.patch({ sessionId: null, sessionName: null, turnIndex: 0 });
  }
}
