// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { RecordEnvelope } from "./record_types";

export class FrameBatch {
  /** Queued envelopes awaiting the next batch drain. A drain takes from `queueHead`, the
   *  index of the oldest envelope still waiting, and never `shift()`s: `Array.prototype.shift`
   *  moves every element behind the first, so draining a backlog of N envelopes one by one would
   *  cost N squared moves (a long session's backlog is its whole record). Taken slots are set to
   *  undefined; `takeEnvelope` compacts. */
  envelopeQueue: ({ sessionId: string; env: RecordEnvelope } | undefined)[] = [];
  queueHead = 0;
  /** Which in-place collections the batch in progress has changed (see `flushBatch`). */
  dirtyEnvelopes = false;
  dirtyTranscript = false;
  dirtyProgress = false;
  dirtyResults = false;
  /** The rAF id of the pending drain callback, or null if none is scheduled. */
  batchRafId: number | null = null;
  /** Chunk buffer for ToolProgress during a batch drain; keyed by callKey, joined at flush. */
  batchChunks: Map<string, string[]> | null = null;
  /** Per-batch signal accumulators. One STREAM_BATCH_FOLDED and at most one
   *  TRANSCRIPT_ROWS_SKIPPED are emitted per frame batch.
   *  `batchFirstSeq`/`batchLastSeq`/`batchSkipLastSeq` are -1 until an envelope with a numeric seq
   *  is seen. */
  batchAppendCount = 0;
  batchFirstSeq = -1;
  batchLastSeq = -1;
  batchSkipCount = 0;
  batchSkipReasons: Record<string, number> = {};
  batchSkipLastSeq = -1;

  clearQueue(): void {
    this.envelopeQueue.length = 0;
    this.queueHead = 0;
  }

  reset(): void {
    this.clearQueue();
    if (this.batchRafId !== null) {
      cancelAnimationFrame(this.batchRafId);
      this.batchRafId = null;
    }
  }
}
