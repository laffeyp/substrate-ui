// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import {
  isToolCallRow,
  isToolResultRow,
  type InputConfirmations,
  type RecordEnvelope,
  type RecordViewFields,
  type TranscriptPort,
} from "./record_types";
import type { ViewStore } from "../pane_view";
import type { ManifestEdit } from "../input/manifest_edit";
import type { KernelProjections } from "../projections/kernel_projections";
import type { RunListing } from "../run_record/run_listing";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { changesWorkspaceFile } from "../../workspace/file_changes";

export interface RowParts {
  store: ViewStore;
  port: TranscriptPort;
  view: RecordView;
  confirmations: InputConfirmations;
  listing: RunListing;
  projections: KernelProjections;
  manifest: ManifestEdit;
}

export class RecordView {
  private nextLocalSeq = -1;
  private readonly pendingWorkspaceCalls = new Map<string, RecordEnvelope>();

  constructor(private readonly store: ViewStore) {}

  readonly seenSeqs = new Set<number>();
  readonly rowSeqs = new Set<number>();
  readonly activityOutstanding = new Map<string, string>();
  readonly openCallKey = new Map<string, string>();
  readonly harnessToolNames = new Map<string, string>();
  readonly thinkingRowSeq = new Map<string, number>();
  readonly replyRowSeq = new Map<string, number>();
  readonly delegateCalls = new Map<string, number>();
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

  loadTurnIndex(nextTurnIndex: number): void {
    this.store.patch({ recordTurnIndex: nextTurnIndex });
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

  workspaceChangeCountAfter(envelope: RecordEnvelope): number | null {
    if (!this.changesWorkspace(envelope)) return null;
    return this.store.snapshot().workspaceChangeCount + 1;
  }

  private changesWorkspace(envelope: RecordEnvelope): boolean {
    if (envelope.kind === EnvelopeKind.FileWritten)
      return changesWorkspaceFile(undefined, envelope);
    const isCall = isToolCallRow(envelope);
    if (!isCall && !isToolResultRow(envelope)) return false;
    const callIdentifier = envelope.payload?.call_id;
    if (typeof callIdentifier !== "string" || !callIdentifier) return false;
    const call = this.pendingWorkspaceCalls.get(callIdentifier);
    if (isCall) {
      if (!call || envelope.seq > call.seq)
        this.pendingWorkspaceCalls.set(callIdentifier, envelope);
      return false;
    }
    return this.resolveWorkspaceCall(callIdentifier, call, envelope);
  }

  private resolveWorkspaceCall(
    callIdentifier: string,
    call: RecordEnvelope | undefined,
    result: RecordEnvelope,
  ): boolean {
    const callKind =
      result.kind === EnvelopeKind.ToolResult
        ? EnvelopeKind.ToolCall
        : EnvelopeKind.HarnessToolCall;
    if (!call || call.kind !== callKind || result.seq <= call.seq) return false;
    this.pendingWorkspaceCalls.delete(callIdentifier);
    return changesWorkspaceFile(call, result);
  }

  emptyDrawn(): Pick<
    RecordViewFields,
    | "transcript"
    | "rawEnvelopes"
    | "progressByCallId"
    | "resultByCallId"
    | "envelopeCount"
    | "workspaceChangeCount"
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
      workspaceChangeCount: 0,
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
    this.pendingWorkspaceCalls.clear();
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
