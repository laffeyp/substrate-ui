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

const BATCH_FRAME_BUDGET_MS = 8;

const STREAM_LINE_LIMIT = 1000;

const QUEUE_COMPACT_MIN = 1024;

function trimStreamText(text: string): { text: string; droppedLines: number } {
  const lines = text.split("\n");
  if (lines.length <= STREAM_LINE_LIMIT + 1) return { text, droppedLines: 0 };
  const kept = lines.slice(lines.length - (STREAM_LINE_LIMIT + 1));
  return { text: kept.join("\n"), droppedLines: lines.length - (STREAM_LINE_LIMIT + 1) };
}

export class StreamFold implements TranscriptPort {
  private readonly follower = new Follower();
  private readonly frames = new FrameBatch();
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
    if (typeof env.seq === "number" && this.view.seenSeqs.has(env.seq)) {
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
      this.beginBatch();
      this.processEnvelope(sessionId, env);
      this.frames.clearQueue();
      this.emitBatchSummaries();
      this.store.patch({});
    }
  }

  private beginBatch(): void {
    this.frames.batchAppendCount = 0;
    this.frames.batchFirstSeq = -1;
    this.frames.batchLastSeq = -1;
    this.frames.batchSkipCount = 0;
    this.frames.batchSkipReasons = {};
    this.frames.batchSkipLastSeq = -1;
  }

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
    this.emitBatchSummaries();
  }

  private processEnvelope(sessionId: string, env: RecordEnvelope): void {
    if (typeof env.seq === "number") this.view.seenSeqs.add(env.seq);
    if (typeof env.seq === "number" && env.seq > this.follower.lastSeq)
      this.follower.lastSeq = env.seq;
    this.frames.batchAppendCount += 1;
    if (typeof env.seq === "number") {
      if (this.frames.batchFirstSeq < 0) this.frames.batchFirstSeq = env.seq;
      this.frames.batchLastSeq = env.seq;
    }
    const recorded = env.kind === EnvelopeKind.UserMessage ? env.payload?.turn_index : undefined;
    if (typeof recorded === "number") this.view.noteRecordedTurn(recorded);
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

  private noteSkipped(env: RecordEnvelope): void {
    if (typeof env.seq !== "number" || this.store.paneId === null) return;
    if (this.view.rowSeqs.has(env.seq)) return;
    const reason =
      env.kind === EnvelopeKind.ToolProgress
        ? TranscriptRowSkippedReason.FOLDED
        : KIND_DISPOSITION_BY_VALUE[env.kind] === "ignored"
          ? TranscriptRowSkippedReason.HIDDEN_KIND
          : TranscriptRowSkippedReason.OTHER;
    this.frames.batchSkipCount += 1;
    this.frames.batchSkipReasons[reason] = (this.frames.batchSkipReasons[reason] ?? 0) + 1;
    if (env.seq > this.frames.batchSkipLastSeq) this.frames.batchSkipLastSeq = env.seq;
  }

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
