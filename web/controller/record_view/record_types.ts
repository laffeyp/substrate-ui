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

/** One envelope on the SSE record stream, mirrored from substrate-side. */
export interface RecordEnvelope {
  seq: number;
  kind: string;
  payload: Record<string, unknown>;
  t?: number;
  schema?: string;
  producer?: { kind?: string; instance?: string } | null;
}

/** One row a View renders for the transcript. Derived from an envelope. */
export interface TranscriptRow {
  seq: number;
  before?: number;
  kind: string;
  role:
    "user" | "model" | "system" | "tool" | "park" | "ended" | "warning" | "compacted" | "thinking";
  text: string;
  toolName?: string;
  toolOk?: boolean;
  // Phase 8 · 21a/21b: expandable tool card. A `ToolCall` row carries
  // its `call_id`, the full `args`, and the `step` from the envelope
  // payload. The matching `ToolResult` row carries the same call_id
  // plus the `output` (or `error`), so the client can pair them and
  // render one card. The row builder in `run_controller.ts`
  // populates these off `payload.args` / `payload.output`.
  callId?: string;
  /** UI sprint 101 — one tool call's identity within the session: `${callId}@${seq of its
   *  ToolCall}`. The kernel numbers call ids per turn (c0, c1, …), so a bare callId recurs
   *  across turns; pairing results, progress and open state by it mixed up calls. */
  callKey?: string;
  args?: string[];
  output?: string;
  error?: string;
  toolStep?: number;
  /** UI sprints 129, 131: `harness` on a harness driver's call to its own tool
   *  (HarnessToolCall); `mcp` on Substrate's ToolCall a harness made over MCP; absent otherwise. */
  toolRoute?: string;
  /** UI sprint 162: `/help`'s list, one entry per command, drawn as rows. */
  helpRows?: { usage: string; about: string }[];
  /** Sprint 452: a user message's chips: the echo's from the bar, then the record's attachments
   *  (with `text`, what the model read: content or the reference line). */
  attachments?: { kind: string; label: string; ref: string; text?: string }[];
}

export interface RecordViewFields {
  transcript: TranscriptRow[];
  parkReason: string | null;
  endedReason: string | null;
  recordTurnIndex: number;
  /** The raw envelope stream for the currently bound session, in seq
   * order. The transcript is a compact projection of this; the stream
   * lens renders it directly. */
  rawEnvelopes: RecordEnvelope[];
  /** Phase 8 item 8: streaming tool output keyed by call_id. Each
   * ToolProgress envelope for a call appends its `chunk` (or on eof,
   * marks the entry closed). The tool card renders `progressByCallId[cid]`
   * beneath the running row and seals when the paired ToolResult lands.
   * Empty for calls that never streamed (calculator, read_file, etc.). */
  progressByCallId: Record<string, { text: string; eof: boolean; droppedLines: number }>;
  /** Sprint 530: the count of envelopes the session has received. */
  envelopeCount: number;
  /** Sprint 530: the count of ToolResult and FileWritten envelopes received. */
  writeCount: number;
  /** Sprint 530: each tool call's result row, keyed by callKey (or callId). */
  resultByCallId: Record<string, TranscriptRow>;
  /** Sprint 723: `rawEnvelopes`, `transcript`, `progressByCallId` and `resultByCallId` grow in
   *  place while the controller folds a batch: the same array or map for as long as the session is
   *  bound, never copied per frame. These four numbers change whenever the collection they name
   *  changes (an append, a replaced row, a new session), so a reader that memoizes on a collection
   *  compares its version, not its reference. */
  envelopesVersion: number;
  transcriptVersion: number;
  progressVersion: number;
  resultsVersion: number;
  /** Sprint 530: the last UserMessage envelope on the record, for the activity strip. */
  lastUserMessage: RecordEnvelope | null;
  /** Sprint 530: the last Returned / Park / SessionEnded envelope, for the activity strip. */
  lastTurnEnd: RecordEnvelope | null;
  /** Sprint 530: tool calls started since the last UserMessage. */
  turnToolCount: number;
  /** Sprint 530: the name of the most recently opened tool call in the current turn (empty when
   * none is open). */
  turnLiveToolName: string;
}

/** A tool card's call row: Substrate's `ToolCall` or a harness driver's `HarnessToolCall`. */
export function isToolCallRow(row: { kind: string }): boolean {
  return row.kind === EnvelopeKind.ToolCall || row.kind === EnvelopeKind.HarnessToolCall;
}

/** A tool card's result row, folded into its call's card. */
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
