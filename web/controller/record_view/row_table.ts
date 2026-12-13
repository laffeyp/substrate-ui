// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The table from envelope kind to the projection that makes its rows, how the transcript treats
// each kind (drawn or hidden), and the call that runs it.

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { EnvelopeKindValue } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "./record_types";
import type { RowParts } from "./record_view";
import {
  projectSessionStarted,
  projectUserMessage,
  projectModelReply,
  projectModelThinking,
  projectModelReplyFragment,
  projectFinalAnswer,
  projectPark,
  projectSessionEnded,
} from "./turn_rows";
import {
  projectToolCall,
  projectHarnessToolCall,
  projectHarnessToolResult,
  projectToolProgress,
  projectToolResult,
} from "./tool_rows";
import {
  projectBackgroundTaskEnded,
  projectTopologyRunStarted,
  projectTopologyRunEnded,
  projectReportWritten,
  projectSessionChanged,
  projectSessionWarning,
  projectTranscriptCompacted,
  projectInputBuildFailed,
  projectRunFinalised,
  projectPredicateQuarantined,
  projectProducerEmittedInvalidEvent,
} from "./notice_rows";

const KIND_DISPOSITION: Record<EnvelopeKindValue, "rendered" | "ignored"> = {
  [EnvelopeKind.SessionStarted]: "rendered",
  [EnvelopeKind.BackgroundTaskEnded]: "rendered",
  [EnvelopeKind.TopologyRunStarted]: "rendered",
  [EnvelopeKind.TopologyRunEnded]: "rendered",
  [EnvelopeKind.ReportWritten]: "rendered",
  [EnvelopeKind.SessionChanged]: "rendered",
  [EnvelopeKind.HarnessToolCall]: "rendered",
  [EnvelopeKind.HarnessToolResult]: "rendered",
  [EnvelopeKind.UserMessage]: "rendered",
  [EnvelopeKind.ModelReply]: "rendered",
  [EnvelopeKind.FinalAnswer]: "rendered",
  [EnvelopeKind.ToolCall]: "rendered",
  [EnvelopeKind.ToolProgress]: "rendered",
  [EnvelopeKind.ToolResult]: "rendered",
  [EnvelopeKind.Park]: "rendered",
  [EnvelopeKind.Returned]: "rendered",
  [EnvelopeKind.SessionEnded]: "rendered",
  [EnvelopeKind.SessionWarning]: "rendered",
  [EnvelopeKind.TranscriptCompacted]: "rendered",
  [EnvelopeKind.InputBuildFailed]: "rendered",
  [EnvelopeKind.RunFinalised]: "rendered",
  [EnvelopeKind.PredicateQuarantined]: "rendered",
  [EnvelopeKind.ProducerEmittedInvalidEvent]: "rendered",
  [EnvelopeKind.FileWritten]: "ignored",
  [EnvelopeKind.ProducerFailed]: "ignored",
  [EnvelopeKind.ProducerCancelled]: "ignored",
  [EnvelopeKind.PromptFragment]: "ignored",
  [EnvelopeKind.PromptComposed]: "ignored",
  [EnvelopeKind.LanguageProfile]: "ignored",
  [EnvelopeKind.ModelThinking]: "rendered",
  [EnvelopeKind.ModelReplyFragment]: "rendered",
  [EnvelopeKind.LanguageDrift]: "ignored",
  [EnvelopeKind.InterruptRequested]: "ignored",
  [EnvelopeKind.SessionEndRequested]: "ignored",
  [EnvelopeKind.RunStarted]: "ignored",
  [EnvelopeKind.TriggerFired]: "ignored",
  [EnvelopeKind.ProducerStarted]: "ignored",
  [EnvelopeKind.ProducerCompleted]: "ignored",
  [EnvelopeKind.TerminationMatched]: "ignored",
  [EnvelopeKind.InjectionApplied]: "ignored",
};
export const KIND_DISPOSITION_BY_VALUE: Record<string, string> = KIND_DISPOSITION;

type RowFold = (parts: RowParts, sessionId: string, env: RecordEnvelope) => void;

const ROW_FOLDS = new Map<string, RowFold>([
  [EnvelopeKind.SessionStarted, projectSessionStarted],
  [EnvelopeKind.UserMessage, projectUserMessage],
  [EnvelopeKind.ModelReply, projectModelReply],
  [EnvelopeKind.ModelThinking, projectModelThinking],
  [EnvelopeKind.ModelReplyFragment, projectModelReplyFragment],
  [EnvelopeKind.FinalAnswer, projectFinalAnswer],
  [EnvelopeKind.ToolCall, projectToolCall],
  [EnvelopeKind.HarnessToolCall, projectHarnessToolCall],
  [EnvelopeKind.HarnessToolResult, projectHarnessToolResult],
  [EnvelopeKind.ToolProgress, projectToolProgress],
  [EnvelopeKind.ToolResult, projectToolResult],
  [EnvelopeKind.Park, projectPark],
  [EnvelopeKind.Returned, projectPark],
  [EnvelopeKind.SessionEnded, projectSessionEnded],
  [EnvelopeKind.BackgroundTaskEnded, projectBackgroundTaskEnded],
  [EnvelopeKind.TopologyRunStarted, projectTopologyRunStarted],
  [EnvelopeKind.TopologyRunEnded, projectTopologyRunEnded],
  [EnvelopeKind.ReportWritten, projectReportWritten],
  [EnvelopeKind.SessionChanged, projectSessionChanged],
  [EnvelopeKind.SessionWarning, projectSessionWarning],
  [EnvelopeKind.TranscriptCompacted, projectTranscriptCompacted],
  [EnvelopeKind.InputBuildFailed, projectInputBuildFailed],
  [EnvelopeKind.RunFinalised, projectRunFinalised],
  [EnvelopeKind.PredicateQuarantined, projectPredicateQuarantined],
  [EnvelopeKind.ProducerEmittedInvalidEvent, projectProducerEmittedInvalidEvent],
]);

export function rowsFor(parts: RowParts, sessionId: string, env: RecordEnvelope): void {
  const fold = ROW_FOLDS.get(env.kind);
  if (fold) {
    fold(parts, sessionId, env);
    return;
  }
  if (!(env.kind in KIND_DISPOSITION_BY_VALUE)) {
    console.warn(`[run_controller] unknown envelope kind ${env.kind} at seq ${env.seq}`);
  }
}
