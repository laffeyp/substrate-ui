// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The table from envelope kind to the projection that makes its rows, how the transcript treats
// each kind (drawn or hidden), and the call that runs it.

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { EnvelopeKindValue } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "./record_types";
import type { RowHost } from "../host";
import type { RecordView } from "./record_view";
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

// Every generated envelope kind is classified here: `rendered` (handleEnvelope has a case that
// shows it) or `ignored` (bookkeeping the transcript does not show). The Record type makes tsc fail
// when the generator adds a kind this table does not name (TypeScript Handbook, exhaustiveness
// checking).
const KIND_DISPOSITION: Record<EnvelopeKindValue, "rendered" | "ignored"> = {
  [EnvelopeKind.SessionStarted]: "rendered",
  [EnvelopeKind.BackgroundTaskEnded]: "rendered",
  // A run in the caller's record, and a run's report in its pane (vocabulary § Z).
  [EnvelopeKind.TopologyRunStarted]: "rendered",
  [EnvelopeKind.TopologyRunEnded]: "rendered",
  [EnvelopeKind.ReportWritten]: "rendered",
  [EnvelopeKind.SessionChanged]: "rendered",
  // A harness driver's tool calls, drawn as tool cards.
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
  // ProducerFailed: a model failure reaches the user as Returned{reason: model_error, detail}.
  // A hand write is drawn in the editor inspector's HISTORY, not the transcript.
  [EnvelopeKind.FileWritten]: "ignored",
  [EnvelopeKind.ProducerFailed]: "ignored",
  // ProducerCancelled: an interrupt reaches the user as Returned{reason: interrupted}.
  [EnvelopeKind.ProducerCancelled]: "ignored",
  [EnvelopeKind.PromptFragment]: "ignored",
  [EnvelopeKind.PromptComposed]: "ignored",
  // Measurements of the turn, not part of the conversation (vocabulary § W).
  [EnvelopeKind.LanguageProfile]: "ignored",
  // The model's thinking, drawn as its own dimmed row (vocabulary § AI).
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

type RowFold = (host: RowHost, state: RecordView, sessionId: string, env: RecordEnvelope) => void;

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

/** The envelope's effect on the snapshot: a transcript row, a state change, or nothing. */
export function rowsFor(
  host: RowHost,
  state: RecordView,
  sessionId: string,
  env: RecordEnvelope,
): void {
  const fold = ROW_FOLDS.get(env.kind);
  if (fold) {
    fold(host, state, sessionId, env);
    return;
  }
  if (!(env.kind in KIND_DISPOSITION_BY_VALUE)) {
    // A kind the generated vocabulary does not know: the kernel emits something
    // scripts/gen_kinds.py did not see. Loud in the console, not silent.
    console.warn(`[run_controller] unknown envelope kind ${env.kind} at seq ${env.seq}`);
  }
}
