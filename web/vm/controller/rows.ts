// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The table from envelope kind to the fold that makes its rows, and the call that runs it.

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../types";
import { KIND_DISPOSITION_BY_VALUE } from "./kind_disposition";
import type { RowHost, RowState } from "./host";
import { foldSessionStarted, foldUserMessage, foldModelReply, foldModelThinking, foldModelReplyFragment, foldFinalAnswer, foldPark, foldSessionEnded } from "./rows_turn";
import { foldToolCall, foldHarnessToolCall, foldHarnessToolResult, foldToolProgress, foldToolResult } from "./rows_tool";
import { foldBackgroundTaskEnded, foldTopologyRunStarted, foldTopologyRunEnded, foldReportWritten, foldSessionChanged, foldSessionWarning, foldTranscriptCompacted, foldInputBuildFailed, foldRunFinalised, foldPredicateQuarantined, foldProducerEmittedInvalidEvent } from "./rows_notice";

type RowFold = (host: RowHost, state: RowState, sessionId: string, env: RecordEnvelope) => void;

const ROW_FOLDS = new Map<string, RowFold>([
  [EnvelopeKind.SessionStarted, foldSessionStarted],
  [EnvelopeKind.UserMessage, foldUserMessage],
  [EnvelopeKind.ModelReply, foldModelReply],
  [EnvelopeKind.ModelThinking, foldModelThinking],
  [EnvelopeKind.ModelReplyFragment, foldModelReplyFragment],
  [EnvelopeKind.FinalAnswer, foldFinalAnswer],
  [EnvelopeKind.ToolCall, foldToolCall],
  [EnvelopeKind.HarnessToolCall, foldHarnessToolCall],
  [EnvelopeKind.HarnessToolResult, foldHarnessToolResult],
  [EnvelopeKind.ToolProgress, foldToolProgress],
  [EnvelopeKind.ToolResult, foldToolResult],
  [EnvelopeKind.Park, foldPark],
  [EnvelopeKind.Returned, foldPark],
  [EnvelopeKind.SessionEnded, foldSessionEnded],
  [EnvelopeKind.BackgroundTaskEnded, foldBackgroundTaskEnded],
  [EnvelopeKind.TopologyRunStarted, foldTopologyRunStarted],
  [EnvelopeKind.TopologyRunEnded, foldTopologyRunEnded],
  [EnvelopeKind.ReportWritten, foldReportWritten],
  [EnvelopeKind.SessionChanged, foldSessionChanged],
  [EnvelopeKind.SessionWarning, foldSessionWarning],
  [EnvelopeKind.TranscriptCompacted, foldTranscriptCompacted],
  [EnvelopeKind.InputBuildFailed, foldInputBuildFailed],
  [EnvelopeKind.RunFinalised, foldRunFinalised],
  [EnvelopeKind.PredicateQuarantined, foldPredicateQuarantined],
  [EnvelopeKind.ProducerEmittedInvalidEvent, foldProducerEmittedInvalidEvent],
]);

/** The envelope's effect on the snapshot: a transcript row, a state change, or nothing. */
export function rowsFor(host: RowHost, state: RowState, sessionId: string, env: RecordEnvelope): void {
  const fold = ROW_FOLDS.get(env.kind);
  if (fold) { fold(host, state, sessionId, env); return; }
  if (!(env.kind in KIND_DISPOSITION_BY_VALUE)) {
    // A kind the generated vocabulary does not know: the kernel emits something
    // scripts/gen_kinds.py did not see. Loud in the console, not silent.
    console.warn(`[session_controller] unknown envelope kind ${env.kind} at seq ${env.seq}`);
  }
}
