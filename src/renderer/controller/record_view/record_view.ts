// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Per-record view state for transcript folding, activity, and recorded workspace changes.

import {
  isToolCallRow,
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
  private readonly pendingNativeCalls = new Map<string, RecordEnvelope>();
  private readonly pendingHarnessCalls = new Map<string, RecordEnvelope>();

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
  private signInRefusal: string | null = null;

  localSeq(): number {
    return this.nextLocalSeq--;
  }

  noteTurnSent(): void {
    if (this.store.snapshot().parkReason != null) this.store.patch({ parkReason: null });
  }

  notePark(reason: string): void {
    this.store.patch({ parkReason: reason });
  }

  noteTurnEnd(refusedBy: string | null): void {
    this.signInRefusal = refusedBy;
  }

  takeSignInRefusal(): string | null {
    const driver = this.signInRefusal;
    this.signInRefusal = null;
    return driver;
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
    const pendingCalls = this.workspaceCallsFor(envelope.kind);
    if (!pendingCalls) return false;
    const callIdentifier = envelope.payload?.call_id;
    if (typeof callIdentifier !== "string" || !callIdentifier) return false;
    const call = pendingCalls.get(callIdentifier);
    if (isToolCallRow(envelope)) {
      if (!call || envelope.seq > call.seq) pendingCalls.set(callIdentifier, envelope);
      return false;
    }
    return this.resolveWorkspaceCall(pendingCalls, callIdentifier, call, envelope);
  }

  private workspaceCallsFor(kind: string): Map<string, RecordEnvelope> | undefined {
    switch (kind) {
      case EnvelopeKind.ToolCall:
      case EnvelopeKind.ToolResult:
        return this.pendingNativeCalls;
      case EnvelopeKind.HarnessToolCall:
      case EnvelopeKind.HarnessToolResult:
        return this.pendingHarnessCalls;
      default:
        return undefined;
    }
  }

  private resolveWorkspaceCall(
    pendingCalls: Map<string, RecordEnvelope>,
    callIdentifier: string,
    call: RecordEnvelope | undefined,
    result: RecordEnvelope,
  ): boolean {
    if (!call || result.seq <= call.seq) return false;
    pendingCalls.delete(callIdentifier);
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
    this.pendingNativeCalls.clear();
    this.pendingHarnessCalls.clear();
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
