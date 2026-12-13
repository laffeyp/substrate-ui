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
import type { AttachHost } from "./host";
import type { OpenSessionAck } from "./run_record/run_record_types";

/** Session-create body per POST /api/session (piece B). */
export interface OpenSessionRequest {
  driver?: string;
  driverParams?: Record<string, unknown>;
  workspace?: string;
  workspaceShape?: string;
  bundle?: string;
  tools?: string[];
  name?: string;
  isolate?: boolean;
  /** The Length and Tone positions; absent is the default. */
  length?: string;
  tone?: string;
}

export class Attach {
  /** Numbers each open and attach; only the latest one's answer is applied. */
  private request = 0;
  private disposed = false;

  constructor(private readonly host: AttachHost) {}

  /** Stop waiting on an end, for a pane that is dropped. */
  dispose(): void {
    this.disposed = true;
  }

  async openSession(request: OpenSessionRequest = {}): Promise<void> {
    if (this.host.snapshot().sessionId) return;
    // A session runs the model the user picked, never the roster's default or a stand-in: with
    // no driver picked, nothing opens.
    const driver = request.driver ?? this.host.snapshot().driver;
    if (!driver) return;
    const body: Record<string, unknown> = { driver };
    // Fold the per-CLI version pick into driver_params
    // before the request goes out. An explicit driver_params.driver_version
    // from the caller wins; otherwise snap.driverVersion[driver] fills it
    // in. The server's daemon_driver_resolver reads params.driver_version
    // and appends the corresponding flag to the CLI argv.
    const chosenVersion = this.host.snapshot().driverVersion[driver];
    const params: Record<string, unknown> = { ...(request.driverParams ?? {}) };
    if (chosenVersion && params.driver_version == null) {
      params.driver_version = chosenVersion;
    }
    // A thinking pick made before the session opened rides the open. An explicit
    // request.driverParams.think wins; the snapshot holds the tri-state pick.
    if (this.host.snapshot().think !== null && params.think == null)
      params.think = this.host.snapshot().think;
    if (this.host.snapshot().reasoningEffort !== null && params.reasoning_effort == null)
      params.reasoning_effort = this.host.snapshot().reasoningEffort;
    if (Object.keys(params).length > 0) body.driver_params = params;
    // The picker sets snap.workspacePath via pickWorkspace when the user picks a real
    // folder. Fall back to that if the caller passed no explicit request.workspace, so a
    // sendTurn() with no args opens the session in the picked folder instead of
    // substrate's default per-session sandbox.
    const workspace = request.workspace ?? this.host.snapshot().workspacePath ?? undefined;
    if (workspace) body.workspace = workspace;
    if (request.workspaceShape) body.workspace_shape = request.workspaceShape;
    const bundle = request.bundle ?? this.host.snapshot().bundleSlug;
    if (bundle) body.bundle = bundle;
    const length = request.length ?? this.host.snapshot().length;
    if (length) body.length = length;
    const tone = request.tone ?? this.host.snapshot().tone;
    if (tone) body.tone = tone;
    if (this.host.snapshot().handoff) body.handoff = this.host.snapshot().handoff;
    if (request.tools) body.tools = request.tools;
    // A name given in the top bar before the session opened goes with the open.
    const name = request.name ?? this.host.snapshot().sessionName;
    if (name) body.name = name;
    if (request.isolate) body.isolate = request.isolate;
    this.host.patch({ connection: PaneDrawnConnection.CONNECTING, lastError: null, driver });
    this.host.emit(Signal.SESSION_OPEN_REQUESTED, {
      driver,
      workspace: request.workspace ?? null,
      bundle: request.bundle ?? null,
    });
    const result = await this.host.client.fetchJson<OpenSessionAck>("/api/session", {
      method: "POST",
      body,
    });
    if (!result.ok) {
      this.host.patch({
        connection: PaneDrawnConnection.CLOSED,
        lastError: `session_open: ${result.detail}`,
      });
      this.host.emit(Signal.SESSION_OPEN_REFUSED, {
        failure_class: result.failureClass,
        detail: result.detail,
      });
      return;
    }
    const ack = result.data;
    this.request += 1;
    this.resetRecord(ack.session_id);
    // AuthPrompt rows persist across session boundaries as a receipt that the user
    // authenticated a CLI. Every other row type is session-bound and clears with the session.
    const carryOver = this.host.snapshot().transcript.filter((row) => row.kind === "AuthPrompt");
    this.host.patch({
      sessionId: ack.session_id,
      sessionName: ack.name ?? null,
      driver,
      bundleSlug: ack.bundle ?? null,
      workspacePath: ack.workspace ?? null,
      workspaceShape: ack.workspace_shape ?? null,
      turnIndex: 0,
      transcript: carryOver,
      rawEnvelopes: [],
      progressByCallId: {},
      envelopeCount: 0,
      writeCount: 0,
      resultByCallId: {},
      lastUserMessage: null,
      lastTurnEnd: null,
      turnToolCount: 0,
      turnLiveToolName: "",
      parkReason: null,
      turnFailure: null,
      backgroundTasks: [],
      runs: [],
      viewOnly: null,
      language: null,
      languageOff: false,
      languageEnabled: true,
      languageClearedSeq: -1,
      languageOpenTick: 0,
      // The thinking switch as the open left it. A pre-session pick rode the POST and
      // the server echoes it back in the ack's driver_params; a non-bool reads as "auto".
      think: typeof ack.driver_params?.think === "boolean" ? ack.driver_params.think : null,
      reasoningEffort:
        typeof ack.driver_params?.reasoning_effort === "string"
          ? ack.driver_params.reasoning_effort
          : null,
      endedReason: null,
    });
    this.host.attachStream(ack.session_id);
    // No graph fetch here: a fresh session has no record until its first turn, so a request now
    // would 404. The SessionStarted handler fetches it once it exists.
    this.host.emit(Signal.SESSION_OPEN_ACKED, {
      session_id: ack.session_id,
      name: ack.name ?? null,
      driver,
    });
  }

  /** Show a run's session in this pane. Its topology writes its messages, so the
   *  pane refuses typing and says why. */
  async attachRun(recordRoot: string, topology: string, runId: string): Promise<void> {
    await this.attachRecordRoot(recordRoot, RecordOpenedHow.RUN);
    // The run's own SessionStarted names its worktree; until then the pane names no workspace.
    this.host.patch({
      viewOnly: `view only: the ${topology} writes this session's messages`,
      sessionName: `${topology} ${runId}`,
      workspacePath: null,
      workspaceShape: null,
    });
  }

  /** Attach a record read-only by its filesystem path (a run's record, or a delegate child's
   *  `child_root` from ToolResult.payload), replaying its envelopes into the snapshot the way
   *  `attachExisting` does for a session. `how` is the path that asked (RECORD_OPENED), which is
   *  written once: attached when the record's stream opens, refused when it errors or closes first
   *  (a missing record's 404 closes the EventSource). */
  async attachRecordRoot(recordRoot: string, how: RecordOpenedHow): Promise<void> {
    this.request += 1;
    this.host.closeStream();
    this.resetRecord(null);
    this.host.patch({
      sessionId: null,
      sessionName: recordRoot,
      turnIndex: 0,
      transcript: [],
      rawEnvelopes: [],
      progressByCallId: {},
      envelopeCount: 0,
      writeCount: 0,
      resultByCallId: {},
      lastUserMessage: null,
      lastTurnEnd: null,
      turnToolCount: 0,
      turnLiveToolName: "",
      parkReason: null,
      turnFailure: null,
      backgroundTasks: [],
      runs: [],
      viewOnly: null,
      language: null,
      languageOff: false,
      languageEnabled: true,
      languageClearedSeq: -1,
      languageOpenTick: 0,
      think: null,
      reasoningEffort: null,
      endedReason: null,
      connection: PaneDrawnConnection.CONNECTING,
    });
    this.host.emit(Signal.CHILD_RECORD_ATTACH_REQUESTED, { record_root: recordRoot });
    let opened = false;
    const decide = (outcome: RecordOpenedOutcome) => {
      if (opened) return;
      opened = true;
      const paneId = this.host.paneId();
      if (paneId !== null) this.host.emit(Signal.RECORD_OPENED, { pane_id: paneId, how, outcome });
    };
    this.host.bindStream(
      this.host.client.streamRecordByPath(recordRoot, -1, {
        onOpen: () => {
          this.host.patch({ connection: PaneDrawnConnection.CONNECTED });
          this.host.emit(Signal.STREAM_ATTACHED, { record_root: recordRoot });
          decide(RecordOpenedOutcome.ATTACHED);
        },
        onEnvelope: (env) => this.host.handleEnvelope(recordRoot, env),
        onClose: () => {
          this.host.patch({ connection: PaneDrawnConnection.CLOSED });
          this.host.emit(Signal.STREAM_CLOSED, { record_root: recordRoot });
          decide(RecordOpenedOutcome.REFUSED);
        },
        onError: () => {
          this.host.patch({ connection: PaneDrawnConnection.RECONNECTING });
          this.host.emit(Signal.STREAM_RECONNECTING, { record_root: recordRoot });
          decide(RecordOpenedOutcome.REFUSED);
        },
      }),
    );
  }

  /** Plan-named alias for `attachExisting`. Kept for the two-shell
   * parity harness which reads action names off the plan doc. */
  async openRecord(sessionId: string): Promise<void> {
    return this.attachExisting(sessionId);
  }

  /** Attach to an existing session (opened by another client or by an
   * earlier boot). Replays every envelope from seq 0 so the visible
   * transcript is the record's full history, then follows live. */
  async attachExisting(sessionId: string): Promise<void> {
    if (!sessionId) return;
    this.host.emit(Signal.SESSION_ATTACH_STARTED, { session_id: sessionId });
    const request = ++this.request;
    // A pane switching to another session stops drawing the one it held now, not when the manifest
    // arrives; otherwise the old session's rows stay under the new one's attach for the length of
    // this fetch.
    const held = this.host.snapshot().sessionId;
    const leaving = held !== null && held !== sessionId;
    if (leaving) {
      this.host.closeStream();
      this.clearDrawn();
    }
    // Look up the manifest so the snapshot's name/driver/workspace
    // fields carry through the same way openSession does.
    const result = await this.host.client.fetchJson<{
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
      this.host.patch({ lastError: `attach: ${result.detail}` });
      // The pane still holds the session it was leaving: draw its record again from the start
      // and follow it.
      if (leaving && this.host.snapshot().sessionId === held) {
        this.resetRecord(held);
        this.clearDrawn();
        this.host.attachStream(held);
      }
      return;
    }
    const manifest = result.data;
    this.resetRecord(manifest.session_id);
    this.host.patch({
      sessionId: manifest.session_id,
      sessionName: manifest.name ?? null,
      driver: manifest.driver ?? this.host.snapshot().driver,
      bundleSlug: manifest.bundle ?? null,
      length: manifest.length ?? null,
      tone: manifest.tone ?? null,
      handoff: manifest.handoff ?? null,
      // The thinking switch read from the manifest's driver_params. A non-bool (unset,
      // or a record that predates the key) reads as null, the tri-state's "auto".
      think:
        typeof manifest.driver_params?.think === "boolean" ? manifest.driver_params.think : null,
      reasoningEffort:
        typeof manifest.driver_params?.reasoning_effort === "string"
          ? manifest.driver_params.reasoning_effort
          : null,
      languageEnabled: manifest.language ?? true,
      workspacePath: manifest.workspace ?? null,
      workspaceShape: manifest.workspace_shape ?? null,
      // The record's next turn, not 0, so a turn sent before the replay lands is keyed right.
      turnIndex: typeof manifest.next_turn_index === "number" ? manifest.next_turn_index : 0,
      transcript: [],
      rawEnvelopes: [],
      progressByCallId: {},
      envelopeCount: 0,
      writeCount: 0,
      resultByCallId: {},
      lastUserMessage: null,
      lastTurnEnd: null,
      turnToolCount: 0,
      turnLiveToolName: "",
      parkReason: null,
      // The server's status at attach. A session that is not running has no
      // turn in flight, so a last turn on the record without a Park ended some other way.
      // An `interrupted` session is one the app stopped mid-turn (killed, crashed); the
      // turn ended with no reply, and the next message resumes the session.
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
      language: null,
      languageOff: false,
      languageClearedSeq: -1,
      languageOpenTick: 0,
      endedReason: null,
      backgroundTasks: [],
      runs: [],
      viewOnly: null,
    });
    this.host.attachStream(manifest.session_id);
    void this.host.refreshRuns();
    this.host.loadTopologyGraph(manifest.session_id).catch(() => undefined);
    this.host.refreshLanguage();
  }

  async endSession(reason: string = "user_exit"): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    this.host.emit(Signal.SESSION_END_REQUESTED, { session_id: sessionId, reason });
    const result = await this.host.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/end`,
      // The server reads `source` (server.py, the /end route) onto the record's
      // SessionEndRequested; a body key `reason` would record every end as "user_end".
      { method: "POST", body: { source: reason } },
    );
    if (!result.ok) {
      this.host.patch({ lastError: `session_end: ${result.detail}` });
      this.forceClose(reason);
      return;
    }
    // The controller owns the session's lifecycle: endSession must not
    // return until the close-emits have fired. The SessionEnded envelope's
    // handler patches endedReason and emits SESSION_ENDED_LOCAL; forceClose
    // below closes the stream and unbinds, whether or not the envelope came.
    // Poll the snapshot's endedReason for up to 2s, then forceClose.
    // STREAM_CLOSED fires once: closeStreamOnEnd emits it only from the call
    // that actually closed an open stream. SESSION_ENDED_LOCAL only fires from
    // the envelope path, so callers of endSession see it only if the server
    // acknowledged with an envelope in time.
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline && !this.disposed) {
      if (this.host.snapshot().endedReason != null) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    // An explicit end unbinds; a session reached by attach stays resumable.
    this.forceClose(reason);
  }

  /** Close the stream on a SessionEnded and keep the session bound. An
   * ended session stays resumable (server-side, in session_registry.turn_sync):
   * the next sendTurn reopens the stream and the server resumes the same record.
   * Attaching an ended session replays its SessionEnded; clearing sessionId here
   * would make the next typed line open a brand-new session and wipe the replayed
   * transcript. */
  private closeStreamOnEnd(reason: string): void {
    const sessionId = this.host.snapshot().sessionId;
    const hadStream = this.host.closeStream();
    this.host.cancelReconnect();
    this.host.patch({ connection: PaneDrawnConnection.CLOSED, endedReason: reason });
    // Emit STREAM_CLOSED once, when this call is the one that closed it;
    // the client-side onClose callback races the patched snapshot.
    if (hadStream && sessionId) this.host.emit(Signal.STREAM_CLOSED, { session_id: sessionId });
  }

  /** Close the stream and unbind the session — an explicit endSession.
   * The next typed line opens a new session. */
  private forceClose(reason: string): void {
    this.closeStreamOnEnd(reason);
    this.host.patch({ sessionId: null, sessionName: null, turnIndex: 0 });
  }

  private clearDrawn(): void {
    this.host.patch({
      transcript: [],
      rawEnvelopes: [],
      progressByCallId: {},
      envelopeCount: 0,
      writeCount: 0,
      resultByCallId: {},
      lastUserMessage: null,
      lastTurnEnd: null,
      turnToolCount: 0,
      turnLiveToolName: "",
    });
  }

  private resetRecord(nextSessionId: string | null): void {
    this.host.resetFold();
    this.host.resetInput(nextSessionId);
    this.host.resetChildren();
    const view = this.host.recordView;
    view.openCallKey.clear();
    view.harnessToolNames.clear();
    view.thinkingRowSeq.clear();
    view.replyRowSeq.clear();
    view.delegateCalls.clear();
    view.lastCompactionCut = null;
    view.endedEmittedFor = null;
  }
}
