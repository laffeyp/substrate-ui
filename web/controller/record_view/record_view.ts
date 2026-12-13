// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { InputConfirmations, RecordViewFields, TranscriptPort } from "./record_types";
import type { ViewStore } from "../pane_view";
import type { KernelProjections } from "../projections/kernel_projections";
import type { RunListing } from "../run_record/run_listing";

export interface RowParts {
  store: ViewStore;
  port: TranscriptPort;
  view: RecordView;
  confirmations: InputConfirmations;
  listing: RunListing;
  projections: KernelProjections;
}

export class RecordView {
  private nextLocalSeq = -1;

  constructor(private readonly store: ViewStore) {}

  /** The seqs in `rawEnvelopes`, so a replayed envelope is found without a scan; cleared wherever
   *  `rawEnvelopes` is. */
  readonly seenSeqs = new Set<number>();
  /** Seqs that produced a transcript row, maintained by `appendTranscript`;
   *  read by `noteSkipped`, which needs no O(n) scan of the transcript. */
  readonly rowSeqs = new Set<number>();
  /** Outstanding tool calls in the current turn, for `turnLiveToolName`. */
  readonly activityOutstanding = new Map<string, string>();
  /** callId → callKey of the ToolCall currently open under that id. */
  readonly openCallKey = new Map<string, string>();
  /** A harness call's tool name by call id, for its result row. */
  readonly harnessToolNames = new Map<string, string>();
  /** A thinking step's transcript row seq, keyed `turn:step`, so its chunks fold
   *  into one dimmed row (the kernel emits one frame under 64 KiB, several above it). */
  readonly thinkingRowSeq = new Map<string, number>();
  readonly replyRowSeq = new Map<string, number>();
  // The open delegate calls with their record time (a child created at or after an open call's time
  // is that call's).
  readonly delegateCalls = new Map<string, number>();
  // The last compaction cut shown, so a repeated cut adds no row (session vocabulary § S.4).
  lastCompactionCut: string | null = null;
  endedEmittedFor: string | null = null;

  localSeq(): number {
    return this.nextLocalSeq--;
  }

  noteTurnSent(): void {
    if (this.store.snapshot().parkReason != null) this.store.patch({ parkReason: null });
  }

  notePark(reason: string): void {
    this.store.patch({ parkReason: reason });
  }

  noteRecordedTurn(turnIndex: number): void {
    if (turnIndex + 1 > this.store.snapshot().recordTurnIndex)
      this.store.patch({ recordTurnIndex: turnIndex + 1 });
  }

  markEnded(reason: string): void {
    this.store.patch({ endedReason: reason });
  }

  clearEnded(): boolean {
    if (this.store.snapshot().endedReason == null) return false;
    this.store.patch({ endedReason: null });
    return true;
  }

  emptyDrawn(): Pick<
    RecordViewFields,
    | "transcript"
    | "rawEnvelopes"
    | "progressByCallId"
    | "resultByCallId"
    | "envelopeCount"
    | "writeCount"
    | "lastUserMessage"
    | "lastTurnEnd"
    | "turnToolCount"
    | "turnLiveToolName"
  > {
    return {
      transcript: [],
      rawEnvelopes: [],
      progressByCallId: {},
      resultByCallId: {},
      envelopeCount: 0,
      writeCount: 0,
      lastUserMessage: null,
      lastTurnEnd: null,
      turnToolCount: 0,
      turnLiveToolName: "",
    };
  }

  empty(): RecordViewFields {
    return {
      ...this.emptyDrawn(),
      envelopesVersion: 0,
      transcriptVersion: 0,
      progressVersion: 0,
      resultsVersion: 0,
      parkReason: null,
      endedReason: null,
      recordTurnIndex: 0,
    };
  }

  reset(): RecordViewFields {
    this.seenSeqs.clear();
    this.rowSeqs.clear();
    this.activityOutstanding.clear();
    this.openCallKey.clear();
    this.harnessToolNames.clear();
    this.thinkingRowSeq.clear();
    this.replyRowSeq.clear();
    this.delegateCalls.clear();
    this.lastCompactionCut = null;
    this.endedEmittedFor = null;
    return this.empty();
  }
}
