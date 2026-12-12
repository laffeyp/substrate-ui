// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the controller's collaborators may do to it: the snapshot, a tag, the transport; and the
// state the row folds keep.

import type { RecordEnvelope, TranscriptRow } from "./record_view/record_types";
import type { PaneView } from "./pane_view";
import type { Signal, SignalPayloads } from "../vocabulary/signals.gen";
import type { SubstrateClient, Unsubscribe } from "../transport/substrate_client";

export interface SnapshotHost {
  /** The controller's current snapshot (a patch replaces it, so read it afresh). */
  snapshot(): PaneView;
  /** Merge `delta` into the snapshot; listeners run unless a batch drain is in progress. */
  patch(delta: Partial<PaneView>): void;
  /** Emit one typed signal at the calling collaborator's site. */
  emit<K extends Signal>(tag: K, payload: SignalPayloads[K]): void;
  /** The transport the collaborator reads and writes through. */
  readonly client: SubstrateClient;
  /** The pane the controller serves, null for a controller no registry spawned. */
  paneId(): number | null;
}

export interface SessionWorkHost extends SnapshotHost {
  /** The open delegate calls with their record time. */
  delegateCalls(): ReadonlyMap<string, number>;
  /** Put a control's outcome in the transcript as a row; `refused` marks a refusal. */
  controlRow(text: string, refused: boolean): void;
}

export interface TurnAttachment {
  kind: string;
  label: string;
  ref: string;
  span?: number[];
  text?: string;
}

export interface SendTurnOptions {
  skill?: string;
  driverCommand?: boolean;
  attachments?: TurnAttachment[];
  onRefused?: () => void;
}

export interface TurnsHost extends SnapshotHost {
  /** Put a control's outcome in the transcript as a row; `refused` marks a refusal. */
  controlRow(text: string, refused: boolean): void;
  /** Open the session the pane has picked a model for. */
  openSession(): Promise<void>;
  /** Open the record stream of a session, resuming after the last seq drawn. */
  attachStream(sessionId: string): void;
  /** Add one transcript row, in place during a drain and as a fresh array otherwise. */
  appendTranscript(row: TranscriptRow): void;
}

export interface AttachHost extends SnapshotHost {
  /** Start the record stream's cursor, seen seqs and queue over. */
  resetFold(): void;
  /** Close the record stream; true when one was open. */
  closeStream(): boolean;
  /** Cancel the pending reconnect of the record stream. */
  cancelReconnect(): void;
  /** Open the record stream of a session, resuming after the last seq drawn. */
  attachStream(sessionId: string): void;
  /** Hold the unsubscribe of a record stream opened by path. */
  bindStream(unsubscribe: Unsubscribe): void;
  /** Queue one envelope of a record opened by path for the fold. */
  handleEnvelope(sessionId: string, env: RecordEnvelope): void;
  /** Reload the runs the session started. */
  refreshRuns(): Promise<void>;
  /** Fetch the record's topology graph into the snapshot. */
  loadTopologyGraph(sessionId: string): Promise<void>;
  /** Fetch the kernel's language view, collapsing calls within 200 ms. */
  refreshLanguage(): void;
  /** Forget the sent messages still waiting, for a pane that moves to `nextSessionId` (null for a
   * record). */
  resetInput(nextSessionId: string | null): void;
  /** Forget the delegate children the pane has announced, and stop reading for more. */
  resetChildren(): void;
  /** What the row folds keep between envelopes. */
  readonly rowState: RowState;
}

export interface PicksHost extends SnapshotHost {
  /** The CLIs whose login flow fits the AuthPromptCard, as the daemon's roster named them. */
  cliLoginSupported(): string[];
  /** Add one transcript row, in place during a drain and as a fresh array otherwise. */
  appendTranscript(row: TranscriptRow): void;
}

export interface SettingsHost extends SnapshotHost {
  /** Add one transcript row, in place during a drain and as a fresh array otherwise. */
  appendTranscript(row: TranscriptRow): void;
}

export interface SlashHost extends SnapshotHost {
  /** Add one transcript row, in place during a drain and as a fresh array otherwise. */
  appendTranscript(row: TranscriptRow): void;
  /** Put a control's outcome in the transcript as a row; `refused` marks a refusal. */
  controlRow(text: string, refused: boolean): void;
  /** End the session by `/exit`. */
  endSession(reason: string): Promise<void>;
  /** Pick the model for the session this pane opens. */
  pickDriver(name: string): void;
  /** Switch the model the open session runs on. */
  setDriver(name: string): Promise<void>;
  /** Rename the current session. */
  renameSession(newName: string): Promise<void>;
  /** Change guidance, length, tone or handoff. */
  setControl(field: "guidance" | "length" | "tone" | "handoff", value: string): Promise<void>;
  /** The session's guidance level, null when its bundle is no level's. */
  guidanceLevel(): string | null;
  /** Set the thinking switch. */
  setThink(value: "on" | "off" | "auto"): Promise<void>;
  /** Set the reasoning level. */
  setReasoningEffort(level: string): Promise<void>;
  /** Send a turn, as `/dellm` does. */
  sendTurn(text: string, opts?: SendTurnOptions): Promise<void>;
  /** Reload the server's sessions, as `/list` shows them. */
  loadLiveSessions(): Promise<void>;
  /** Interrupt the turn in flight, as `/interrupt` does. */
  interruptTurn(): Promise<void>;
  /** Fetch the kernel's language view, collapsing calls within 200 ms. */
  refreshLanguage(): void;
  /** Reload the runs the session started. */
  refreshRuns(): Promise<void>;
  /** Stop a run the session started. */
  stopRun(runId: string): Promise<void>;
}

export interface RowHost {
  /** The controller's current snapshot (a patch replaces it, so read it afresh). */
  snapshot(): PaneView;
  /** Merge `delta` into the snapshot; listeners run unless a batch drain is in progress. */
  patch(delta: Partial<PaneView>): void;
  /** Emit one typed signal at the calling fold's site. */
  emit<K extends Signal>(tag: K, payload: SignalPayloads[K]): void;
  /** Add one transcript row, in place during a drain and as a fresh array otherwise. */
  appendTranscript(row: TranscriptRow): void;
  /** Append a tool call's streamed chunk to its progress entry (in place during a drain). */
  progress(key: string, chunk: string, eof: boolean): void;
  /** Mark a call's progress entry finished when its result arrives (in place during a drain). */
  sealProgress(key: string): void;
  /** Read the session's delegate children, announcing the new ones. */
  refreshChildren(since?: number): Promise<void>;
  /** Reload the session's background tasks. */
  refreshTasks(): Promise<void>;
  /** Reload the runs the session started. */
  refreshRuns(): Promise<void>;
  /** Fetch the kernel's language view, collapsing calls within 200 ms. */
  refreshLanguage(): void;
  /** Fetch the record's topology graph into the snapshot. */
  loadTopologyGraph(sessionId: string): Promise<void>;
  /** Note that SESSION_ENDED_LOCAL has been emitted for this session. */
  ended(sessionId: string): void;
  /** The seqs of the local echoes still waiting for their message on the record, in send order. */
  readonly waitingEchoes: number[];
  /** An echo's seq to the seq of its save warning. */
  readonly saveWarnings: Map<number, number>;
  /** The seqs that produced a transcript row. */
  readonly rowSeqs: Set<number>;
}

export interface FoldHost {
  /** The controller's live snapshot object, which a drain writes in place. */
  snapshot(): PaneView;
  /** Swap in the snapshot a flush built, with its versions raised; listeners are not told. */
  replaceSnapshot(next: PaneView): void;
  /** Merge `delta` into the snapshot; listeners run unless a batch drain is in progress. */
  patch(delta: Partial<PaneView>): void;
  /** Emit one typed signal at the calling fold's site. */
  emit<K extends Signal>(tag: K, payload: SignalPayloads[K]): void;
  /** Tell every snapshot listener. */
  notifyListeners(): void;
  /** The transport the stream opens through. */
  readonly client: SubstrateClient;
  /** The pane the controller serves, null for a controller no registry spawned. */
  paneId(): number | null;
  /** What a row fold may do to the controller. */
  rowHost(): RowHost;
  /** What the row folds keep between envelopes. */
  readonly rowState: RowState;
  /** The turn submitted and not yet acknowledged, or null. */
  pendingAck(): { sessionId: string; turnIndex: number } | null;
  /** Mark the pending turn acknowledged. */
  clearPendingAck(): void;
}

export class RowState {
  /** callId → callKey of the ToolCall currently open under that id. */
  openCallKey = new Map<string, string>();
  /** A harness call's tool name by call id, for its result row. */
  harnessToolNames = new Map<string, string>();
  /** A thinking step's transcript row seq, keyed `turn:step`, so its chunks fold
   *  into one dimmed row (the kernel emits one frame under 64 KiB, several above it). */
  thinkingRowSeq = new Map<string, number>();
  replyRowSeq = new Map<string, number>();
  // The open delegate calls with their record time (a child created at or after an open call's time
  // is that call's).
  delegateCalls = new Map<string, number>();
  // The last compaction cut shown, so a repeated cut adds no row (session vocabulary § S.4).
  lastCompactionCut: string | null = null;

  /** Forget everything, for a session or record attach that starts over. */
  reset(): void {
    this.openCallKey.clear();
    this.harnessToolNames.clear();
    this.thinkingRowSeq.clear();
    this.replyRowSeq.clear();
    this.delegateCalls.clear();
    this.lastCompactionCut = null;
  }
}
