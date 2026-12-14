// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { RecordEnvelope } from "./record_types";

export class FrameBatch {
  envelopeQueue: ({ sessionId: string; env: RecordEnvelope } | undefined)[] = [];
  queueHead = 0;
  dirtyEnvelopes = false;
  dirtyTranscript = false;
  dirtyProgress = false;
  dirtyResults = false;
  batchRafId: number | null = null;
  batchChunks: Map<string, string[]> | null = null;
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
