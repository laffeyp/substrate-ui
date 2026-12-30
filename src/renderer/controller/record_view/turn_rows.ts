// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The rows and state changes of a session's turns: start, message, reply, thinking, park, end.

import { TranscriptRole } from "./record_types";
import type { RecordEnvelope, TranscriptRow } from "./record_types";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { Signal } from "../../vocabulary/signals.gen";
import { summariseModelError } from "./model_error_summary";
import { isSignInRefusal } from "./sign_in_refusal";
import type { RowParts } from "./record_view";

const LEGACY_PARK_REASONS: Record<string, string> = {
  final_answer: "replied",
  interrupt: "interrupted",
};
const LEGACY_SESSION_END_REASONS: Record<string, string> = { timeout: "turn_cap" };

function settleStreamedReply(parts: RowParts, seq: number, finalText: string): void {
  const streamed = rowOf(parts, seq);
  if (finalText === "") parts.port.remove(seq);
  else if (streamed) parts.port.replace(seq, { ...streamed, text: finalText });
}

function rowOf(parts: RowParts, seq: number): TranscriptRow | undefined {
  const transcript = parts.store.snapshot().transcript;
  for (let i = transcript.length - 1; i >= 0; i--)
    if (transcript[i].seq === seq) return transcript[i];
  return undefined;
}

export function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

export function projectSessionStarted(
  parts: RowParts,
  sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const driver =
    payload.driver_model != null ? String(payload.driver_model) : parts.store.snapshot().driver;
  const bundle =
    payload.bundle == null ? parts.store.snapshot().bundleSlug : String(payload.bundle);
  parts.manifest.load({ driver, bundle, tools_withheld: textOrNull(payload.tools_withheld) });
  if (parts.store.snapshot().viewOnly && payload.workspace_path) {
    parts.store.patch({
      workspacePath: String(payload.workspace_path),
      workspaceShape: String(payload.workspace_shape ?? "") || null,
    });
  }
  if (!parts.store.snapshot().topologyGraph) {
    parts.projections.loadTopologyGraph(sessionId).catch(() => undefined);
  }
  return;
}

export function projectUserMessage(parts: RowParts, sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  const text = String(payload.text ?? "");
  const { replaces, warning } = parts.confirmations.recorded(sessionId, env);
  parts.view.clearEnded();
  parts.view.noteTurnSent();
  const rows = rowsBySeq(parts, [replaces, warning]);
  const echo = replaces === null ? undefined : rows.get(replaces);
  const warningRow = warning === null ? undefined : rows.get(warning);
  const recorded = Array.isArray(payload.attachments)
    ? (payload.attachments as { kind: string; label: string; ref: string; text?: string }[])
    : undefined;
  const echoed = echo ?? { kind: env.kind, role: TranscriptRole.User, text };
  const row = recorded?.length ? { ...echoed, attachments: recorded } : echoed;
  if (echo === undefined) {
    parts.port.append({ ...row, seq: env.seq });
    return;
  }
  parts.port.remove(echo.seq);
  if (warningRow) parts.port.remove(warningRow.seq);
  parts.port.append({ ...row, seq: env.seq });
  if (warningRow) parts.port.append(warningRow);
}

function rowsBySeq(parts: RowParts, seqs: (number | null)[]): Map<number, TranscriptRow> {
  const wanted = new Set(seqs.filter((seq): seq is number => seq !== null));
  const found = new Map<number, TranscriptRow>();
  if (wanted.size === 0) return found;
  for (const row of parts.store.snapshot().transcript)
    if (wanted.has(row.seq)) found.set(row.seq, row);
  return found;
}

export function projectModelReply(parts: RowParts, _sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  const replyKey = `${typeof payload.turn_index === "number" ? payload.turn_index : 0}:${typeof payload.step === "number" ? payload.step : 0}`;
  const streamedSeq = parts.view.replyRowSeq.get(replyKey);
  if (streamedSeq !== undefined) {
    parts.view.replyRowSeq.delete(replyKey);
    const finalText = typeof payload.text === "string" ? payload.text : "";
    settleStreamedReply(parts, streamedSeq, finalText);
    return;
  }
  if (!String(payload.text ?? "")) return;
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: TranscriptRole.Model,
    text: String(payload.text ?? ""),
  });
  return;
}

export function projectModelThinking(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const turn = typeof payload.turn_index === "number" ? payload.turn_index : 0;
  const step = typeof payload.step === "number" ? payload.step : 0;
  const chunk = typeof payload.chunk === "string" ? payload.chunk : "";
  const key = `${turn}:${step}`;
  const seq = parts.view.thinkingRowSeq.get(key);
  if (seq !== undefined) {
    const grown = rowOf(parts, seq);
    if (grown) parts.port.replace(seq, { ...grown, text: grown.text + chunk });
    return;
  }
  parts.port.append({ seq: env.seq, kind: env.kind, role: TranscriptRole.Thinking, text: chunk });
  if (typeof env.seq === "number") parts.view.thinkingRowSeq.set(key, env.seq);
  return;
}

export function projectModelReplyFragment(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const turn = typeof payload.turn_index === "number" ? payload.turn_index : 0;
  const step = typeof payload.step === "number" ? payload.step : 0;
  const chunk = typeof payload.chunk === "string" ? payload.chunk : "";
  const key = `${turn}:${step}`;
  const seq = parts.view.replyRowSeq.get(key);
  if (seq !== undefined) {
    const grown = rowOf(parts, seq);
    if (grown) parts.port.replace(seq, { ...grown, text: grown.text + chunk });
    return;
  }
  parts.port.append({
    seq: env.seq,
    kind: EnvelopeKind.ModelReply,
    role: TranscriptRole.Model,
    text: chunk,
  });
  if (typeof env.seq === "number") parts.view.replyRowSeq.set(key, env.seq);
  return;
}

export function projectFinalAnswer(parts: RowParts, _sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  const text = String(payload.text ?? "");
  const last = parts.store.snapshot().transcript[parts.store.snapshot().transcript.length - 1];
  if (!text || (last && last.role === TranscriptRole.Model && last.text === text)) return;
  parts.port.append({ seq: env.seq, kind: env.kind, role: TranscriptRole.Warning, text });
  return;
}

export function projectPark(parts: RowParts, _sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  const raw = String(payload.reason ?? "");
  const reason = LEGACY_PARK_REASONS[raw] ?? raw;
  const detail = String(payload.detail ?? "");
  parts.view.notePark(reason);
  const driver = parts.store.snapshot().driver;
  parts.view.noteTurnEnd(detail && driver && isSignInRefusal(detail) ? driver : null);
  parts.projections.refreshLanguage();
  if (detail) {
    const shaped = summariseModelError(detail);
    parts.port.append({
      seq: parts.port.localSeq(),
      before: env.seq,
      kind: "ModelError",
      role: TranscriptRole.Warning,
      text: `! model_error: ${shaped}`,
    });
  }
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: TranscriptRole.Park,
    text: parts.store.snapshot().viewOnly
      ? `· returned (${reason})`
      : `· returned (${reason}) — your turn`,
  });
  parts.store.emit(Signal.TURN_PARKED, { park_reason: reason });
  return;
}

export function projectSessionEnded(parts: RowParts, sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  const raw = String(payload.reason ?? "server_end");
  const reason = LEGACY_SESSION_END_REASONS[raw] ?? raw;
  parts.view.endedEmittedFor = sessionId;
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: TranscriptRole.Ended,
    text: `session ended (${reason})`,
  });
  parts.view.markEnded(reason);
  parts.store.emit(Signal.SESSION_ENDED_LOCAL, { reason });
  return;
}
