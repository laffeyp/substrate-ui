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
  /** The seq of the record's entry this local row is drawn before, when it explains that entry. */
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

/** A tool card's call row: Substrate's `ToolCall` or a harness driver's `HarnessToolCall`. */
export function isToolCallRow(row: { kind: string }): boolean {
  return row.kind === EnvelopeKind.ToolCall || row.kind === EnvelopeKind.HarnessToolCall;
}

/** A tool card's result row, folded into its call's card. */
export function isToolResultRow(row: { kind: string }): boolean {
  return row.kind === EnvelopeKind.ToolResult || row.kind === EnvelopeKind.HarnessToolResult;
}
