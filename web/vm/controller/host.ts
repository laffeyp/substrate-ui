// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a row fold may do to the controller: read and change the snapshot, emit a tag, refresh a view, write a tool call's progress.

import type { Snapshot, TranscriptRow } from "../types";
import type { Signal, SignalPayloads } from "../signals.gen";

export interface RowHost {
  /** The controller's current snapshot (a patch replaces it, so read it afresh). */
  snapshot(): Snapshot;
  /** Merge `delta` into the snapshot; listeners run unless a batch drain is in progress. */
  patch(delta: Partial<Snapshot>): void;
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
