// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// How the transcript treats each envelope kind (drawn or hidden), and the reason strings old records carry.

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { EnvelopeKindValue } from "../../vocabulary/envelope_kinds.gen";

// Park.reason values on records before vocabulary v0.3, read as Returned.reason (§ K.3).
export const LEGACY_PARK_REASONS: Record<string, string> = { final_answer: "replied", interrupt: "interrupted" };
// SessionEnded.reason on older records: the turn cap wrote "timeout", read as "turn_cap" (vocabulary.py
// LEGACY_SESSION_END_REASONS).
export const LEGACY_SESSION_END_REASONS: Record<string, string> = { timeout: "turn_cap" };

// Every generated envelope kind is classified here: `rendered` (handleEnvelope has a case that shows it) or
// `ignored` (bookkeeping the transcript does not show). The Record type makes tsc fail when the generator
// adds a kind this table does not name (TypeScript Handbook, exhaustiveness checking).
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
