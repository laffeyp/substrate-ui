// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The controller's record stream and its fold: attach, queue, per-frame drain, flush and the
// per-frame tags.

import type { RecordEnvelope, TranscriptPort, TranscriptRow } from "./record_view/record_types";
import type { PaneView, ViewStore } from "./pane_view";
import type { SubstrateClient, Unsubscribe } from "../transport/substrate_client";
import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import { PaneDrawnConnection, Signal, TranscriptRowSkippedReason } from "../vocabulary/signals.gen";
import { KIND_DISPOSITION_BY_VALUE } from "./record_view/row_table";
import type { RecordView, RowParts } from "./record_view/record_view";
import { Follower } from "./record_view/record_follower";
import type { ConnectionState } from "./record_view/record_follower";
import { FrameBatch } from "./record_view/frame_batch";
import { rowsFor } from "./record_view/row_table";

/** Milliseconds per frame the batch drain budgets before yielding to the next rAF. */
const BATCH_FRAME_BUDGET_MS = 8;

/** Each call's streaming output keeps at most this many lines in the page. */
const STREAM_LINE_LIMIT = 1000;

/** The fewest taken slots before the envelope queue compacts (see `takeEnvelope`). */
const QUEUE_COMPACT_MIN = 1024;

/** Trim `text` to its last STREAM_LINE_LIMIT lines. Returns the trimmed text and how many
 *  lines were dropped. A partial last line (no trailing newline) counts as one of the kept lines.
 */
function trimStreamText(text: string): { text: string; droppedLines: number } {
  const lines = text.split("\n");
  if (lines.length <= STREAM_LINE_LIMIT + 1) return { text, droppedLines: 0 };
  const kept = lines.slice(lines.length - (STREAM_LINE_LIMIT + 1));
  return { text: kept.join("\n"), droppedLines: lines.length - (STREAM_LINE_LIMIT + 1) };
}

export class StreamFold implements TranscriptPort {
  private readonly follower = new Follower();
  private readonly frames = new FrameBatch();
  /** True while `drainBatch` is processing; `patch` suppresses listeners during a drain. */
  draining = false;

  private rows!: RowParts;

  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly view: RecordView,
  ) {}

  bindRows(rows: RowParts): void {
    this.rows = rows;
  }

  empty(): { connection: ConnectionState } {
    return this.follower.empty();
  }

  reset(): void {
    this.follower.reset();
    this.frames.reset();
  }

  bindStream(unsubscribe: Unsubscribe): void {
    this.follower.unsubscribeStream = unsubscribe;
  }

  closeStream(): boolean {
    const had = this.follower.unsubscribeStream != null;
    if (this.follower.unsubscribeStream) {
      this.follower.unsubscribeStream();
      this.follower.unsubscribeStream = null;
    }
    return had;
  }

  cancelReconnect(): void {
    if (this.follower.reconnectTimer) {
      clearTimeout(this.follower.reconnectTimer);
      this.follower.reconnectTimer = null;
    }
  }

  disconnect(): void {
    this.cancelReconnect();
    this.closeStream();
    this.frames.reset();
  }

  attachStream(sessionId: string): void {
    if (this.follower.unsubscribeStream) {
      this.follower.unsubscribeStream();
      this.follower.unsubscribeStream = null;
    }
    this.store.patch({ connection: PaneDrawnConnection.CONNECTING });
    // `this.follower.lastSeq` is the resume cursor the controller's own reconnect carries. A
    // reconnect through `handleStreamError` builds a fresh EventSource, which cannot set an initial
    // Last-Event-ID; `streamRecord` passes `this.follower.lastSeq` as the `since_seq` query
    // parameter, which the server honours the same way as a Last-Event-ID header, so the reconnect
    // resumes past the last seq it drew rather than replaying the record and leaning on `seenSeqs`.
    this.follower.unsubscribeStream = this.client.streamRecord(sessionId, this.follower.lastSeq, {
      onOpen: () => {
        this.store.patch({ connection: PaneDrawnConnection.CONNECTED });
        this.store.emit(Signal.STREAM_ATTACHED, { session_id: sessionId });
      },
      onEnvelope: (env) => this.handleEnvelope(sessionId, env),
      onClose: () => this.handleStreamClose(sessionId),
      onError: () => this.handleStreamError(sessionId),
    });
  }

  private handleStreamClose(sessionId: string): void {
    // Graceful close on RunFinalised; the SessionEnded envelope already
    // updated state. Move connection to closed and stop.
    if (this.store.snapshot().sessionId !== sessionId) return;
    this.store.patch({ connection: PaneDrawnConnection.CLOSED });
    this.store.emit(Signal.STREAM_CLOSED, { session_id: sessionId });
  }

  private handleStreamError(sessionId: string): void {
    if (this.store.snapshot().sessionId !== sessionId) return;
    this.store.patch({ connection: PaneDrawnConnection.RECONNECTING });
    this.store.emit(Signal.STREAM_RECONNECTING, { session_id: sessionId });
    if (this.follower.reconnectTimer) return;
    this.follower.reconnectTimer = setTimeout(() => {
      this.follower.reconnectTimer = null;
      if (this.store.snapshot().sessionId === sessionId) this.attachStream(sessionId);
    }, 1000);
  }

  handleEnvelope(sessionId: string, env: RecordEnvelope): void {
    // Queue the envelope and schedule a batch drain on the next animation frame.
    // Duplicate-seq detection stays synchronous so a reconnect's replay never queues.
    if (typeof env.seq === "number" && this.view.seenSeqs.has(env.seq)) {
      // A replayed envelope is its own one-row batch skip: it is rejected before the queue,
      // so it is not part of any frame's fold.
      if (this.store.paneId !== null)
        this.store.emit(Signal.TRANSCRIPT_ROWS_SKIPPED, {
          count: 1,
          reasons: { [TranscriptRowSkippedReason.DUPLICATE_SEQ]: 1 },
          last_seq: env.seq,
        });
      return;
    }
    this.frames.envelopeQueue.push({ sessionId, env });
    if (typeof requestAnimationFrame === "function") {
      if (this.frames.batchRafId === null) {
        this.frames.batchRafId = requestAnimationFrame(() => {
          this.frames.batchRafId = null;
          void this.drainBatch();
        });
      }
    } else {
      // No requestAnimationFrame (node tests): each envelope is its own batch.
      this.beginBatch();
      this.processEnvelope(sessionId, env);
      this.frames.clearQueue();
      this.emitBatchSummaries();
      this.store.patch({});
    }
  }

  /** Reset the per-batch signal accumulators at the start of a frame's fold. */
  private beginBatch(): void {
    this.frames.batchAppendCount = 0;
    this.frames.batchFirstSeq = -1;
    this.frames.batchLastSeq = -1;
    this.frames.batchSkipCount = 0;
    this.frames.batchSkipReasons = {};
    this.frames.batchSkipLastSeq = -1;
  }

  /** Emit the frame's batch summaries — one STREAM_BATCH_FOLDED for the envelopes folded,
   *  one TRANSCRIPT_ROWS_SKIPPED for the rows skipped — in place of per-envelope tags.
   *  STREAM_BATCH_FOLDED comes first (it raises T4's appended high-water);
   *  TRANSCRIPT_ROWS_SKIPPED's last_seq advances T4's answered high-water for the skipped rows
   *  (electron/main/invariants). */
  private emitBatchSummaries(): void {
    if (this.frames.batchAppendCount > 0) {
      this.store.emit(Signal.STREAM_BATCH_FOLDED, {
        count: this.frames.batchAppendCount,
        first_seq: this.frames.batchFirstSeq,
        last_seq: this.frames.batchLastSeq,
      });
    }
    if (this.frames.batchSkipCount > 0 && this.store.paneId !== null) {
      this.store.emit(Signal.TRANSCRIPT_ROWS_SKIPPED, {
        count: this.frames.batchSkipCount,
        reasons: this.frames.batchSkipReasons,
        last_seq: this.frames.batchSkipLastSeq,
      });
    }
  }

  /** The oldest queued envelope. The slot is released at once; once the taken slots are at least
   *  half the array (and at least QUEUE_COMPACT_MIN), the live tail moves to the front in one
   *  `splice`, which copies at most as many elements as the takes since the last compaction:
   *  constant per take, amortized. */
  private takeEnvelope(): { sessionId: string; env: RecordEnvelope } {
    const item = this.frames.envelopeQueue[this.frames.queueHead]!;
    this.frames.envelopeQueue[this.frames.queueHead] = undefined;
    this.frames.queueHead += 1;
    if (this.frames.queueHead === this.frames.envelopeQueue.length) this.frames.clearQueue();
    else if (
      this.frames.queueHead >= QUEUE_COMPACT_MIN &&
      this.frames.queueHead * 2 >= this.frames.envelopeQueue.length
    ) {
      this.frames.envelopeQueue.splice(0, this.frames.queueHead);
      this.frames.queueHead = 0;
    }
    return item;
  }

  /** Drain the envelope queue in one pass, then fire listeners once.
   *  For large backlogs (opening a long session), yields after BATCH_FRAME_BUDGET_MS
   *  and resumes in the next frame. During the drain, rawEnvelopes, transcript, progressByCallId
   *  and resultByCallId are mutated in place; flushBatch raises the versions of those that changed.
   */
  drainBatch(): void | Promise<void> {
    this.draining = true;
    this.frames.batchChunks = new Map();
    this.beginBatch();
    const start = performance.now();
    while (this.frames.queueHead < this.frames.envelopeQueue.length) {
      if (performance.now() - start > BATCH_FRAME_BUDGET_MS) {
        this.flushBatch();
        this.draining = false;
        this.store.patch({});
        this.frames.batchRafId = requestAnimationFrame(() => {
          this.frames.batchRafId = null;
          void this.drainBatch();
        });
        return;
      }
      const { sessionId, env } = this.takeEnvelope();
      this.processEnvelope(sessionId, env);
    }
    this.flushBatch();
    this.draining = false;
    this.store.patch({});
  }

  /** Join chunk buffers and raise the version of each collection the batch changed. The arrays and
   *  maps are not copied: a copy per frame would make a frame's cost grow with the record (193,605
   *  envelopes took 4 whole-record copies a frame). The snapshot object is new, so a reader of the
   *  object redraws; a reader that memoizes on a collection compares its version. */
  private flushBatch(): void {
    if (this.frames.batchChunks) {
      for (const [key, chunks] of this.frames.batchChunks) {
        const entry = this.store.snapshot().progressByCallId[key];
        if (entry) {
          const trimmed = trimStreamText(chunks.join(""));
          entry.text = trimmed.text;
          entry.droppedLines += trimmed.droppedLines;
          this.frames.dirtyProgress = true;
        }
      }
      this.frames.batchChunks = null;
    }
    const s = this.store.snapshot();
    this.store.patch({
      envelopesVersion: this.frames.dirtyEnvelopes ? s.envelopesVersion + 1 : s.envelopesVersion,
      transcriptVersion: this.frames.dirtyTranscript
        ? s.transcriptVersion + 1
        : s.transcriptVersion,
      progressVersion: this.frames.dirtyProgress ? s.progressVersion + 1 : s.progressVersion,
      resultsVersion: this.frames.dirtyResults ? s.resultsVersion + 1 : s.resultsVersion,
    });
    this.frames.dirtyEnvelopes = false;
    this.frames.dirtyTranscript = false;
    this.frames.dirtyProgress = false;
    this.frames.dirtyResults = false;
    // One STREAM_BATCH_FOLDED / TRANSCRIPT_ROWS_SKIPPED per frame, after the snapshot is
    // fresh. A mid-drain yield flushes a partial batch; the next frame's drainBatch calls
    // beginBatch.
    this.emitBatchSummaries();
  }

  /** Process one envelope into the snapshot. */
  private processEnvelope(sessionId: string, env: RecordEnvelope): void {
    if (typeof env.seq === "number") this.view.seenSeqs.add(env.seq);
    if (typeof env.seq === "number" && env.seq > this.follower.lastSeq)
      this.follower.lastSeq = env.seq;
    // Accumulate into the frame's batch; emitBatchSummaries fires one STREAM_BATCH_FOLDED at flush.
    this.frames.batchAppendCount += 1;
    if (typeof env.seq === "number") {
      if (this.frames.batchFirstSeq < 0) this.frames.batchFirstSeq = env.seq;
      this.frames.batchLastSeq = env.seq;
    }
    const pending = this.rows.input.ackPending;
    if (
      pending &&
      pending.sessionId === sessionId &&
      env.kind === EnvelopeKind.UserMessage &&
      env.payload?.turn_index === pending.turnIndex
    ) {
      this.rows.input.ackPending = null;
      this.store.emit(Signal.TURN_ACK, { session_id: sessionId });
    }
    const recorded = env.kind === EnvelopeKind.UserMessage ? env.payload?.turn_index : undefined;
    if (typeof recorded === "number" && recorded + 1 > this.store.snapshot().turnIndex)
      this.store.patch({ turnIndex: recorded + 1 });
    const isWrite = env.kind === EnvelopeKind.ToolResult || env.kind === EnvelopeKind.FileWritten;
    const isCall = env.kind === EnvelopeKind.ToolCall || env.kind === EnvelopeKind.HarnessToolCall;
    const isResult =
      env.kind === EnvelopeKind.ToolResult || env.kind === EnvelopeKind.HarnessToolResult;
    const isTurnEnd =
      env.kind === EnvelopeKind.Returned ||
      env.kind === EnvelopeKind.Park ||
      env.kind === EnvelopeKind.SessionEnded;
    if (this.draining) {
      this.store.snapshot().rawEnvelopes.push(env);
      this.frames.dirtyEnvelopes = true;
      this.store.snapshot().envelopeCount++;
      if (isWrite) this.store.snapshot().writeCount++;
      if (env.kind === EnvelopeKind.UserMessage) {
        this.store.snapshot().lastUserMessage = env;
        this.store.snapshot().turnToolCount = 0;
        this.store.snapshot().turnLiveToolName = "";
        this.view.activityOutstanding.clear();
      }
      if (isTurnEnd) this.store.snapshot().lastTurnEnd = env;
      if (isCall) {
        this.store.snapshot().turnToolCount++;
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        const toolName = typeof env.payload?.tool === "string" ? env.payload.tool : "tool";
        if (callId) this.view.activityOutstanding.set(callId, toolName);
        this.store.snapshot().turnLiveToolName = toolName;
      }
      if (isResult) {
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        if (callId) this.view.activityOutstanding.delete(callId);
        const last = this.view.activityOutstanding.size
          ? Array.from(this.view.activityOutstanding.values()).pop()!
          : "";
        this.store.snapshot().turnLiveToolName = last;
      }
    } else {
      const activityPatch: Partial<PaneView> = {};
      if (env.kind === EnvelopeKind.UserMessage) {
        activityPatch.lastUserMessage = env;
        activityPatch.turnToolCount = 0;
        activityPatch.turnLiveToolName = "";
        this.view.activityOutstanding.clear();
      }
      if (isTurnEnd) activityPatch.lastTurnEnd = env;
      if (isCall) {
        activityPatch.turnToolCount = this.store.snapshot().turnToolCount + 1;
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        const toolName = typeof env.payload?.tool === "string" ? env.payload.tool : "tool";
        if (callId) this.view.activityOutstanding.set(callId, toolName);
        activityPatch.turnLiveToolName = toolName;
      }
      if (isResult) {
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        if (callId) this.view.activityOutstanding.delete(callId);
        activityPatch.turnLiveToolName = this.view.activityOutstanding.size
          ? Array.from(this.view.activityOutstanding.values()).pop()!
          : "";
      }
      this.store.patch({
        rawEnvelopes: [...this.store.snapshot().rawEnvelopes, env],
        envelopeCount: this.store.snapshot().envelopeCount + 1,
        ...(isWrite ? { writeCount: this.store.snapshot().writeCount + 1 } : {}),
        ...activityPatch,
      });
    }
    rowsFor(this.rows, sessionId, env);
    this.noteSkipped(env);
  }

  /** T4: an entry that made no transcript row of its own is TRANSCRIPT_ROW_SKIPPED, with the
   *  reason the controller's own table gives; a row it made is drawn by Row.tsx, or folded into its
   *  call's card by Transcript.tsx. Reads `rowSeqs`, not the transcript. */
  private noteSkipped(env: RecordEnvelope): void {
    if (typeof env.seq !== "number" || this.store.paneId === null) return;
    if (this.view.rowSeqs.has(env.seq)) return;
    const reason =
      env.kind === EnvelopeKind.ToolProgress
        ? TranscriptRowSkippedReason.FOLDED
        : KIND_DISPOSITION_BY_VALUE[env.kind] === "ignored"
          ? TranscriptRowSkippedReason.HIDDEN_KIND
          : TranscriptRowSkippedReason.OTHER;
    // Accumulate into the frame's batch; emitBatchSummaries fires one TRANSCRIPT_ROWS_SKIPPED
    // at flush. last_seq is the highest skipped seq in the batch, which T4 reads to advance the
    // pane's answered high-water (electron/main/invariants).
    this.frames.batchSkipCount += 1;
    this.frames.batchSkipReasons[reason] = (this.frames.batchSkipReasons[reason] ?? 0) + 1;
    if (env.seq > this.frames.batchSkipLastSeq) this.frames.batchSkipLastSeq = env.seq;
  }

  /** A tool call's streamed chunk, written under its card. Outside a batch drain a fresh
   *  progressByCallId map is built so a re-render follows; in a drain the chunk is buffered and the
   *  entry updated in place. */
  progress(key: string, chunk: string, eof: boolean): void {
    const prior = this.store.snapshot().progressByCallId[key] ?? {
      text: "",
      eof: false,
      droppedLines: 0,
    };
    if (this.draining && this.frames.batchChunks) {
      if (!this.frames.batchChunks.has(key)) this.frames.batchChunks.set(key, [prior.text]);
      this.frames.batchChunks.get(key)!.push(chunk);
      this.store.snapshot().progressByCallId[key] = {
        text: prior.text,
        eof: prior.eof || eof,
        droppedLines: prior.droppedLines,
      };
      this.frames.dirtyProgress = true;
    } else {
      const trimmed = trimStreamText(prior.text + chunk);
      const nextEntry = {
        text: trimmed.text,
        eof: prior.eof || eof,
        droppedLines: prior.droppedLines + trimmed.droppedLines,
      };
      this.store.patch({
        progressByCallId: { ...this.store.snapshot().progressByCallId, [key]: nextEntry },
      });
    }
  }

  /** Seal the ToolProgress stream of the call whose ToolResult arrived. */
  sealProgress(callKey: string): void {
    if (callKey && this.store.snapshot().progressByCallId[callKey]) {
      const entry = this.store.snapshot().progressByCallId[callKey];
      if (!entry.eof) {
        if (this.draining) {
          entry.eof = true;
          this.frames.dirtyProgress = true;
        } else {
          this.store.patch({
            progressByCallId: {
              ...this.store.snapshot().progressByCallId,
              [callKey]: { text: entry.text, eof: true, droppedLines: entry.droppedLines },
            },
          });
        }
      }
    }
  }

  localSeq(): number {
    return this.view.localSeq();
  }

  appendNote(text: string, refused: boolean): void {
    this.append({
      seq: this.view.localSeq(),
      kind: refused ? "ControlRefused" : "ControlSet",
      role: refused ? "warning" : "system",
      text,
    });
  }

  replace(seq: number, row: TranscriptRow): void {
    this.store.patch({
      transcript: this.store.snapshot().transcript.map((held) => (held.seq === seq ? row : held)),
    });
  }

  remove(seq: number): void {
    this.store.patch({
      transcript: this.store.snapshot().transcript.filter((held) => held.seq !== seq),
    });
  }

  append(row: TranscriptRow): void {
    if (typeof row.seq === "number") this.view.rowSeqs.add(row.seq);
    const isResult =
      row.kind === EnvelopeKind.ToolResult || row.kind === EnvelopeKind.HarnessToolResult;
    const rKey = isResult ? (row.callKey ?? row.callId) : undefined;
    if (this.draining) {
      this.store.snapshot().transcript.push(row);
      this.frames.dirtyTranscript = true;
      if (rKey) {
        this.store.snapshot().resultByCallId[rKey] = row;
        this.frames.dirtyResults = true;
      }
    } else {
      const resultPatch = rKey
        ? { resultByCallId: { ...this.store.snapshot().resultByCallId, [rKey]: row } }
        : {};
      this.store.patch({ transcript: [...this.store.snapshot().transcript, row], ...resultPatch });
    }
  }
}
