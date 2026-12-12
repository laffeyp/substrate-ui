// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The controller's record stream and its fold: attach, queue, per-frame drain, flush and the
// per-frame tags.

import type { RecordEnvelope, TranscriptRow } from "./record_view/record_types";
import type { PaneView } from "./pane_view";
import type { Unsubscribe } from "../transport/substrate_client";
import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import { PaneDrawnConnection, Signal, TranscriptRowSkippedReason } from "../vocabulary/signals.gen";
import { KIND_DISPOSITION_BY_VALUE } from "./record_view/row_table";
import type { FoldHost } from "./host";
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

export class StreamFold {
  private unsubscribeStream: Unsubscribe | null = null;
  private lastSeq = -1;
  /** The seqs in `rawEnvelopes`, so a replayed envelope is found without a scan; cleared wherever
   *  `rawEnvelopes` is. */
  private readonly seenSeqs = new Set<number>();
  /** Seqs that produced a transcript row, maintained by `appendTranscript`;
   *  read by `noteSkipped`, which needs no O(n) scan of the transcript. */
  readonly rowSeqs = new Set<number>();
  /** Queued envelopes awaiting the next batch drain. A drain takes from `queueHead`, the
   *  index of the oldest envelope still waiting, and never `shift()`s: `Array.prototype.shift`
   *  moves every element behind the first, so draining a backlog of N envelopes one by one would
   *  cost N squared moves (a long session's backlog is its whole record). Taken slots are set to
   *  undefined; `takeEnvelope` compacts. */
  private envelopeQueue: ({ sessionId: string; env: RecordEnvelope } | undefined)[] = [];
  private queueHead = 0;
  /** Which in-place collections the batch in progress has changed (see `flushBatch`). */
  private dirtyEnvelopes = false;
  private dirtyTranscript = false;
  private dirtyProgress = false;
  private dirtyResults = false;
  /** The rAF id of the pending drain callback, or null if none is scheduled. */
  private batchRafId: number | null = null;
  /** True while `drainBatch` is processing; `patch` suppresses listeners during a drain. */
  draining = false;
  /** Chunk buffer for ToolProgress during a batch drain; keyed by callKey, joined at flush. */
  private batchChunks: Map<string, string[]> | null = null;
  /** Per-batch signal accumulators. One STREAM_BATCH_FOLDED and at most one
   *  TRANSCRIPT_ROWS_SKIPPED are emitted per frame batch.
   *  `batchFirstSeq`/`batchLastSeq`/`batchSkipLastSeq` are -1 until an envelope with a numeric seq
   *  is seen. */
  private batchAppendCount = 0;
  private batchFirstSeq = -1;
  private batchLastSeq = -1;
  private batchSkipCount = 0;
  private batchSkipReasons: Record<string, number> = {};
  private batchSkipLastSeq = -1;
  /** Outstanding tool calls in the current turn, for `turnLiveToolName`. */
  private activityOutstanding = new Map<string, string>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly host: FoldHost) {}

  reset(): void {
    this.lastSeq = -1;
    this.seenSeqs.clear();
    this.rowSeqs.clear();
    this.cancelPendingBatch();
    this.activityOutstanding.clear();
  }

  bindStream(unsubscribe: Unsubscribe): void {
    this.unsubscribeStream = unsubscribe;
  }

  closeStream(): boolean {
    const had = this.unsubscribeStream != null;
    if (this.unsubscribeStream) {
      this.unsubscribeStream();
      this.unsubscribeStream = null;
    }
    return had;
  }

  cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  disconnect(): void {
    this.cancelReconnect();
    this.closeStream();
    this.cancelPendingBatch();
  }

  private cancelPendingBatch(): void {
    this.clearQueue();
    if (this.batchRafId !== null) {
      cancelAnimationFrame(this.batchRafId);
      this.batchRafId = null;
    }
  }

  attachStream(sessionId: string): void {
    if (this.unsubscribeStream) {
      this.unsubscribeStream();
      this.unsubscribeStream = null;
    }
    this.host.patch({ connection: PaneDrawnConnection.CONNECTING });
    // `this.lastSeq` is the resume cursor the controller's own reconnect carries. A
    // reconnect through `handleStreamError` builds a fresh EventSource, which cannot set an initial
    // Last-Event-ID; `streamRecord` passes `this.lastSeq` as the `since_seq` query parameter, which
    // the server honours the same way as a Last-Event-ID header, so the reconnect resumes past the
    // last seq it drew rather than replaying the record and leaning on `seenSeqs`.
    this.unsubscribeStream = this.host.client.streamRecord(sessionId, this.lastSeq, {
      onOpen: () => {
        this.host.patch({ connection: PaneDrawnConnection.CONNECTED });
        this.host.emit(Signal.STREAM_ATTACHED, { session_id: sessionId });
      },
      onEnvelope: (env) => this.handleEnvelope(sessionId, env),
      onClose: () => this.handleStreamClose(sessionId),
      onError: () => this.handleStreamError(sessionId),
    });
  }

  private handleStreamClose(sessionId: string): void {
    // Graceful close on RunFinalised; the SessionEnded envelope already
    // updated state. Move connection to closed and stop.
    if (this.host.snapshot().sessionId !== sessionId) return;
    this.host.patch({ connection: PaneDrawnConnection.CLOSED });
    this.host.emit(Signal.STREAM_CLOSED, { session_id: sessionId });
  }

  private handleStreamError(sessionId: string): void {
    if (this.host.snapshot().sessionId !== sessionId) return;
    this.host.patch({ connection: PaneDrawnConnection.RECONNECTING });
    this.host.emit(Signal.STREAM_RECONNECTING, { session_id: sessionId });
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.host.snapshot().sessionId === sessionId) this.attachStream(sessionId);
    }, 1000);
  }

  handleEnvelope(sessionId: string, env: RecordEnvelope): void {
    // Queue the envelope and schedule a batch drain on the next animation frame.
    // Duplicate-seq detection stays synchronous so a reconnect's replay never queues.
    if (typeof env.seq === "number" && this.seenSeqs.has(env.seq)) {
      // A replayed envelope is its own one-row batch skip: it is rejected before the queue,
      // so it is not part of any frame's fold.
      if (this.host.paneId() !== null)
        this.host.emit(Signal.TRANSCRIPT_ROWS_SKIPPED, {
          count: 1,
          reasons: { [TranscriptRowSkippedReason.DUPLICATE_SEQ]: 1 },
          last_seq: env.seq,
        });
      return;
    }
    this.envelopeQueue.push({ sessionId, env });
    if (typeof requestAnimationFrame === "function") {
      if (this.batchRafId === null) {
        this.batchRafId = requestAnimationFrame(() => {
          this.batchRafId = null;
          void this.drainBatch();
        });
      }
    } else {
      // No requestAnimationFrame (node tests): each envelope is its own batch.
      this.beginBatch();
      this.processEnvelope(sessionId, env);
      this.clearQueue();
      this.emitBatchSummaries();
      this.host.notifyListeners();
    }
  }

  /** Reset the per-batch signal accumulators at the start of a frame's fold. */
  private beginBatch(): void {
    this.batchAppendCount = 0;
    this.batchFirstSeq = -1;
    this.batchLastSeq = -1;
    this.batchSkipCount = 0;
    this.batchSkipReasons = {};
    this.batchSkipLastSeq = -1;
  }

  /** Emit the frame's batch summaries — one STREAM_BATCH_FOLDED for the envelopes folded,
   *  one TRANSCRIPT_ROWS_SKIPPED for the rows skipped — in place of per-envelope tags.
   *  STREAM_BATCH_FOLDED comes first (it raises T4's appended high-water);
   *  TRANSCRIPT_ROWS_SKIPPED's last_seq advances T4's answered high-water for the skipped rows
   *  (electron/main/invariants). */
  private emitBatchSummaries(): void {
    if (this.batchAppendCount > 0) {
      this.host.emit(Signal.STREAM_BATCH_FOLDED, {
        count: this.batchAppendCount,
        first_seq: this.batchFirstSeq,
        last_seq: this.batchLastSeq,
      });
    }
    if (this.batchSkipCount > 0 && this.host.paneId() !== null) {
      this.host.emit(Signal.TRANSCRIPT_ROWS_SKIPPED, {
        count: this.batchSkipCount,
        reasons: this.batchSkipReasons,
        last_seq: this.batchSkipLastSeq,
      });
    }
  }

  /** The oldest queued envelope. The slot is released at once; once the taken slots are at least
   *  half the array (and at least QUEUE_COMPACT_MIN), the live tail moves to the front in one
   *  `splice`, which copies at most as many elements as the takes since the last compaction:
   *  constant per take, amortized. */
  private takeEnvelope(): { sessionId: string; env: RecordEnvelope } {
    const item = this.envelopeQueue[this.queueHead]!;
    this.envelopeQueue[this.queueHead] = undefined;
    this.queueHead += 1;
    if (this.queueHead === this.envelopeQueue.length) this.clearQueue();
    else if (
      this.queueHead >= QUEUE_COMPACT_MIN &&
      this.queueHead * 2 >= this.envelopeQueue.length
    ) {
      this.envelopeQueue.splice(0, this.queueHead);
      this.queueHead = 0;
    }
    return item;
  }

  private clearQueue(): void {
    this.envelopeQueue.length = 0;
    this.queueHead = 0;
  }

  /** Drain the envelope queue in one pass, then fire listeners once.
   *  For large backlogs (opening a long session), yields after BATCH_FRAME_BUDGET_MS
   *  and resumes in the next frame. During the drain, rawEnvelopes, transcript, progressByCallId
   *  and resultByCallId are mutated in place; flushBatch raises the versions of those that changed.
   */
  drainBatch(): void | Promise<void> {
    this.draining = true;
    this.batchChunks = new Map();
    this.beginBatch();
    const start = performance.now();
    while (this.queueHead < this.envelopeQueue.length) {
      if (performance.now() - start > BATCH_FRAME_BUDGET_MS) {
        this.draining = false;
        this.flushBatch();
        this.host.notifyListeners();
        this.batchRafId = requestAnimationFrame(() => {
          this.batchRafId = null;
          void this.drainBatch();
        });
        return;
      }
      const { sessionId, env } = this.takeEnvelope();
      this.processEnvelope(sessionId, env);
    }
    this.draining = false;
    this.flushBatch();
    this.host.notifyListeners();
  }

  /** Join chunk buffers and raise the version of each collection the batch changed. The arrays and
   *  maps are not copied: a copy per frame would make a frame's cost grow with the record (193,605
   *  envelopes took 4 whole-record copies a frame). The snapshot object is new, so a reader of the
   *  object redraws; a reader that memoizes on a collection compares its version. */
  private flushBatch(): void {
    if (this.batchChunks) {
      for (const [key, chunks] of this.batchChunks) {
        const entry = this.host.snapshot().progressByCallId[key];
        if (entry) {
          const trimmed = trimStreamText(chunks.join(""));
          entry.text = trimmed.text;
          entry.droppedLines += trimmed.droppedLines;
          this.dirtyProgress = true;
        }
      }
      this.batchChunks = null;
    }
    const s = this.host.snapshot();
    this.host.replaceSnapshot({
      ...s,
      envelopesVersion: this.dirtyEnvelopes ? s.envelopesVersion + 1 : s.envelopesVersion,
      transcriptVersion: this.dirtyTranscript ? s.transcriptVersion + 1 : s.transcriptVersion,
      progressVersion: this.dirtyProgress ? s.progressVersion + 1 : s.progressVersion,
      resultsVersion: this.dirtyResults ? s.resultsVersion + 1 : s.resultsVersion,
    });
    this.dirtyEnvelopes = false;
    this.dirtyTranscript = false;
    this.dirtyProgress = false;
    this.dirtyResults = false;
    // One STREAM_BATCH_FOLDED / TRANSCRIPT_ROWS_SKIPPED per frame, after the snapshot is
    // fresh. A mid-drain yield flushes a partial batch; the next frame's drainBatch calls
    // beginBatch.
    this.emitBatchSummaries();
  }

  /** Process one envelope into the snapshot. */
  private processEnvelope(sessionId: string, env: RecordEnvelope): void {
    if (typeof env.seq === "number") this.seenSeqs.add(env.seq);
    if (typeof env.seq === "number" && env.seq > this.lastSeq) this.lastSeq = env.seq;
    // Accumulate into the frame's batch; emitBatchSummaries fires one STREAM_BATCH_FOLDED at flush.
    this.batchAppendCount += 1;
    if (typeof env.seq === "number") {
      if (this.batchFirstSeq < 0) this.batchFirstSeq = env.seq;
      this.batchLastSeq = env.seq;
    }
    const pending = this.host.pendingAck();
    if (
      pending &&
      pending.sessionId === sessionId &&
      env.kind === EnvelopeKind.UserMessage &&
      env.payload?.turn_index === pending.turnIndex
    ) {
      this.host.clearPendingAck();
      this.host.emit(Signal.TURN_ACK, { session_id: sessionId });
    }
    const recorded = env.kind === EnvelopeKind.UserMessage ? env.payload?.turn_index : undefined;
    if (typeof recorded === "number" && recorded + 1 > this.host.snapshot().turnIndex)
      this.host.patch({ turnIndex: recorded + 1 });
    const isWrite = env.kind === EnvelopeKind.ToolResult || env.kind === EnvelopeKind.FileWritten;
    const isCall = env.kind === EnvelopeKind.ToolCall || env.kind === EnvelopeKind.HarnessToolCall;
    const isResult =
      env.kind === EnvelopeKind.ToolResult || env.kind === EnvelopeKind.HarnessToolResult;
    const isTurnEnd =
      env.kind === EnvelopeKind.Returned ||
      env.kind === EnvelopeKind.Park ||
      env.kind === EnvelopeKind.SessionEnded;
    if (this.draining) {
      this.host.snapshot().rawEnvelopes.push(env);
      this.dirtyEnvelopes = true;
      this.host.snapshot().envelopeCount++;
      if (isWrite) this.host.snapshot().writeCount++;
      if (env.kind === EnvelopeKind.UserMessage) {
        this.host.snapshot().lastUserMessage = env;
        this.host.snapshot().turnToolCount = 0;
        this.host.snapshot().turnLiveToolName = "";
        this.activityOutstanding.clear();
      }
      if (isTurnEnd) this.host.snapshot().lastTurnEnd = env;
      if (isCall) {
        this.host.snapshot().turnToolCount++;
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        const toolName = typeof env.payload?.tool === "string" ? env.payload.tool : "tool";
        if (callId) this.activityOutstanding.set(callId, toolName);
        this.host.snapshot().turnLiveToolName = toolName;
      }
      if (isResult) {
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        if (callId) this.activityOutstanding.delete(callId);
        const last = this.activityOutstanding.size
          ? Array.from(this.activityOutstanding.values()).pop()!
          : "";
        this.host.snapshot().turnLiveToolName = last;
      }
    } else {
      const activityPatch: Partial<PaneView> = {};
      if (env.kind === EnvelopeKind.UserMessage) {
        activityPatch.lastUserMessage = env;
        activityPatch.turnToolCount = 0;
        activityPatch.turnLiveToolName = "";
        this.activityOutstanding.clear();
      }
      if (isTurnEnd) activityPatch.lastTurnEnd = env;
      if (isCall) {
        activityPatch.turnToolCount = this.host.snapshot().turnToolCount + 1;
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        const toolName = typeof env.payload?.tool === "string" ? env.payload.tool : "tool";
        if (callId) this.activityOutstanding.set(callId, toolName);
        activityPatch.turnLiveToolName = toolName;
      }
      if (isResult) {
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        if (callId) this.activityOutstanding.delete(callId);
        activityPatch.turnLiveToolName = this.activityOutstanding.size
          ? Array.from(this.activityOutstanding.values()).pop()!
          : "";
      }
      this.host.patch({
        rawEnvelopes: [...this.host.snapshot().rawEnvelopes, env],
        envelopeCount: this.host.snapshot().envelopeCount + 1,
        ...(isWrite ? { writeCount: this.host.snapshot().writeCount + 1 } : {}),
        ...activityPatch,
      });
    }
    rowsFor(this.host.rowHost(), this.host.rowState, sessionId, env);
    this.noteSkipped(env);
  }

  /** T4: an entry that made no transcript row of its own is TRANSCRIPT_ROW_SKIPPED, with the
   *  reason the controller's own table gives; a row it made is drawn by Row.tsx, or folded into its
   *  call's card by Transcript.tsx. Reads `rowSeqs`, not the transcript. */
  private noteSkipped(env: RecordEnvelope): void {
    if (typeof env.seq !== "number" || this.host.paneId() === null) return;
    if (this.rowSeqs.has(env.seq)) return;
    const reason =
      env.kind === EnvelopeKind.ToolProgress
        ? TranscriptRowSkippedReason.FOLDED
        : KIND_DISPOSITION_BY_VALUE[env.kind] === "ignored"
          ? TranscriptRowSkippedReason.HIDDEN_KIND
          : TranscriptRowSkippedReason.OTHER;
    // Accumulate into the frame's batch; emitBatchSummaries fires one TRANSCRIPT_ROWS_SKIPPED
    // at flush. last_seq is the highest skipped seq in the batch, which T4 reads to advance the
    // pane's answered high-water (electron/main/invariants).
    this.batchSkipCount += 1;
    this.batchSkipReasons[reason] = (this.batchSkipReasons[reason] ?? 0) + 1;
    if (env.seq > this.batchSkipLastSeq) this.batchSkipLastSeq = env.seq;
  }

  /** A tool call's streamed chunk, written under its card. Outside a batch drain a fresh
   *  progressByCallId map is built so a re-render follows; in a drain the chunk is buffered and the
   *  entry updated in place. */
  writeProgress(key: string, chunk: string, eof: boolean): void {
    const prior = this.host.snapshot().progressByCallId[key] ?? {
      text: "",
      eof: false,
      droppedLines: 0,
    };
    if (this.draining && this.batchChunks) {
      if (!this.batchChunks.has(key)) this.batchChunks.set(key, [prior.text]);
      this.batchChunks.get(key)!.push(chunk);
      this.host.snapshot().progressByCallId[key] = {
        text: prior.text,
        eof: prior.eof || eof,
        droppedLines: prior.droppedLines,
      };
      this.dirtyProgress = true;
    } else {
      const trimmed = trimStreamText(prior.text + chunk);
      const nextEntry = {
        text: trimmed.text,
        eof: prior.eof || eof,
        droppedLines: prior.droppedLines + trimmed.droppedLines,
      };
      this.host.patch({
        progressByCallId: { ...this.host.snapshot().progressByCallId, [key]: nextEntry },
      });
    }
  }

  /** Seal the ToolProgress stream of the call whose ToolResult arrived. */
  sealProgress(callKey: string): void {
    if (callKey && this.host.snapshot().progressByCallId[callKey]) {
      const entry = this.host.snapshot().progressByCallId[callKey];
      if (!entry.eof) {
        if (this.draining) {
          entry.eof = true;
          this.dirtyProgress = true;
        } else {
          this.host.patch({
            progressByCallId: {
              ...this.host.snapshot().progressByCallId,
              [callKey]: { text: entry.text, eof: true, droppedLines: entry.droppedLines },
            },
          });
        }
      }
    }
  }

  appendTranscript(row: TranscriptRow): void {
    if (typeof row.seq === "number") this.rowSeqs.add(row.seq);
    const isResult =
      row.kind === EnvelopeKind.ToolResult || row.kind === EnvelopeKind.HarnessToolResult;
    const rKey = isResult ? (row.callKey ?? row.callId) : undefined;
    if (this.draining) {
      this.host.snapshot().transcript.push(row);
      this.dirtyTranscript = true;
      if (rKey) {
        this.host.snapshot().resultByCallId[rKey] = row;
        this.dirtyResults = true;
      }
    } else {
      const resultPatch = rKey
        ? { resultByCallId: { ...this.host.snapshot().resultByCallId, [rKey]: row } }
        : {};
      this.host.patch({ transcript: [...this.host.snapshot().transcript, row], ...resultPatch });
    }
  }
}
