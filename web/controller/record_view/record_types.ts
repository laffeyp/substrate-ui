// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";

export const TranscriptRole = {
  User: "user",
  Model: "model",
  Tool: "tool",
  Park: "park",
  Ended: "ended",
  Warning: "warning",
} as const;

export type TranscriptRoleValue = (typeof TranscriptRole)[keyof typeof TranscriptRole];

export interface RecordEnvelope {
  seq: number;
  kind: string;
  payload: Record<string, unknown>;
  t?: number;
  schema?: string;
  producer?: { kind?: string; instance?: string } | null;
}

export interface TranscriptRow {
  seq: number;
  before?: number;
  kind: string;
  role:
    "user" | "model" | "system" | "tool" | "park" | "ended" | "warning" | "compacted" | "thinking";
  text: string;
  toolName?: string;
  toolOk?: boolean;
  callId?: string;
  callKey?: string;
  args?: string[];
  output?: string;
  error?: string;
  toolStep?: number;
  toolRoute?: string;
  helpRows?: { usage: string; about: string }[];
  attachments?: { kind: string; label: string; ref: string; text?: string }[];
}

export interface RecordViewFields {
  transcript: TranscriptRow[];
  parkReason: string | null;
  endedReason: string | null;
  recordTurnIndex: number;
  rawEnvelopes: RecordEnvelope[];
  progressByCallId: Record<string, { text: string; eof: boolean; droppedLines: number }>;
  envelopeCount: number;
  writeCount: number;
  resultByCallId: Record<string, TranscriptRow>;
  envelopesVersion: number;
  transcriptVersion: number;
  progressVersion: number;
  resultsVersion: number;
  lastUserMessage: RecordEnvelope | null;
  lastTurnEnd: RecordEnvelope | null;
  turnToolCount: number;
  turnLiveToolName: string;
}

export function isToolCallRow(row: { kind: string }): boolean {
  return row.kind === EnvelopeKind.ToolCall || row.kind === EnvelopeKind.HarnessToolCall;
}

export function isToolResultRow(row: { kind: string }): boolean {
  return row.kind === EnvelopeKind.ToolResult || row.kind === EnvelopeKind.HarnessToolResult;
}

export interface TranscriptPort {
  append(row: TranscriptRow): void;
  replace(seq: number, row: TranscriptRow): void;
  remove(seq: number): void;
  appendNote(text: string, refused: boolean): void;
  localSeq(): number;
  progress(key: string, chunk: string, eof: boolean): void;
  sealProgress(callKey: string): void;
}

export interface InputConfirmations {
  recorded(
    sessionId: string,
    envelope: RecordEnvelope,
  ): { replaces: number | null; warning: number | null };
}
