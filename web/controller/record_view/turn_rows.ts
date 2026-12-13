// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The rows and state changes of a session's turns: start, message, reply, thinking, park, end.

import type { RecordEnvelope, TranscriptRow } from "./record_types";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { Signal } from "../../vocabulary/signals.gen";
import { summariseModelError } from "./model_error_summary";
import type { RowParts } from "./record_view";

// Park.reason values on records before vocabulary v0.3, read as Returned.reason (§ K.3).
const LEGACY_PARK_REASONS: Record<string, string> = {
  final_answer: "replied",
  interrupt: "interrupted",
};
// SessionEnded.reason on older records: the turn cap wrote "timeout", read as "turn_cap"
// (vocabulary.py LEGACY_SESSION_END_REASONS).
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
  parts.store.patch({ driver, bundleSlug: bundle });
  // A run's pane has no manifest; its record names the worktree it works in.
  if (parts.store.snapshot().viewOnly && payload.workspace_path) {
    parts.store.patch({
      workspacePath: String(payload.workspace_path),
      workspaceShape: String(payload.workspace_shape ?? "") || null,
    });
  }
  // A fresh session's record exists from its first turn, and this
  // envelope is read off it: fetch the graph here if nothing (an
  // attach) loaded it yet.
  if (!parts.store.snapshot().topologyGraph) {
    parts.projections.loadTopologyGraph(sessionId).catch(() => undefined);
  }
  return;
}

export function projectUserMessage(parts: RowParts, _sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  const text = String(payload.text ?? "");
  // A message after a SessionEnded means the session resumed on the same record.
  if (parts.store.snapshot().endedReason != null) parts.store.patch({ endedReason: null });
  // A message on the record after a park is a turn running, whoever sent it: a message
  // queued while the last turn ran starts on the server with no sendTurn here. Clearing parkReason
  // lets Esc, which interrupts only a running turn, act.
  if (parts.store.snapshot().parkReason != null) parts.store.patch({ parkReason: null });
  // Replace the local echo appended in sendTurn. The row moves to the end: envelopes arrive
  // in seq order, and record frames that were still arriving when the echo went up (a
  // reattach's backlog) belong above the message, not below it. The echo is the oldest one
  // still waiting with this text (identity, not the first row with the same words: a refused echo
  // waits for nothing); with none waiting, the message is someone else's or a replay, and is added.
  const transcript = parts.store.snapshot().transcript;
  const waitingSeq = parts.input.waitingEchoes.find((seq) =>
    transcript.some((row) => row.seq === seq && row.text === text),
  );
  if (waitingSeq !== undefined)
    parts.input.waitingEchoes.splice(parts.input.waitingEchoes.indexOf(waitingSeq), 1);
  const echoIndex =
    waitingSeq === undefined ? -1 : transcript.findIndex((row) => row.seq === waitingSeq);
  const rest =
    echoIndex >= 0
      ? [...transcript.slice(0, echoIndex), ...transcript.slice(echoIndex + 1)]
      : transcript;
  // The record's attachments (with what the model read) replace the echo's chips.
  const recorded = Array.isArray(payload.attachments)
    ? (payload.attachments as { kind: string; label: string; ref: string; text?: string }[])
    : undefined;
  const echoed = echoIndex >= 0 ? transcript[echoIndex] : { kind: env.kind, role: "user", text };
  const row = recorded?.length ? { ...echoed, attachments: recorded } : echoed;
  // The echo's save warning moves with it and stays under the message.
  const warningSeq =
    echoIndex >= 0 ? parts.input.saveWarnings.get(transcript[echoIndex].seq) : undefined;
  const warning = warningSeq === undefined ? undefined : rest.find((r) => r.seq === warningSeq);
  if (warningSeq !== undefined) parts.input.saveWarnings.delete(transcript[echoIndex].seq);
  if (typeof env.seq === "number") parts.view.rowSeqs.add(env.seq);
  // With no echo to replace (a replayed record, or someone else's message) the row is an append,
  // done in place like every other row of a batch; copying the whole transcript for each message
  // would make a replay cost the square of its length.
  if (echoIndex < 0) {
    parts.port.append({ ...row, seq: env.seq } as TranscriptRow);
    return;
  }
  parts.store.patch({
    transcript: [
      ...rest.filter((r) => r !== warning),
      { ...row, seq: env.seq } as TranscriptRow,
      ...(warning ? [warning] : []),
    ],
  });
  return;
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
  // Vocabulary v0.3: a model call that only requests a tool writes a ModelReply with no text.
  if (!String(payload.text ?? "")) return;
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "model",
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
  // The model's thinking (vocabulary § AI), drawn as one dimmed row per
  // (turn, step). The kernel emits one frame under 64 KiB and several above it; the chunks
  // fold by `turn:step` so the transcript shows one row that grows as later chunks land.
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
  parts.port.append({ seq: env.seq, kind: env.kind, role: "thinking", text: chunk });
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
    role: "model",
    text: chunk,
  });
  if (typeof env.seq === "number") parts.view.replyRowSeq.set(key, env.seq);
  return;
}

export function projectFinalAnswer(parts: RowParts, _sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  // A bail-final answer with distinct text still shows; a normal duplicate
  // of the preceding ModelReply is skipped so the transcript doesn't
  // double-print.
  const text = String(payload.text ?? "");
  const last = parts.store.snapshot().transcript[parts.store.snapshot().transcript.length - 1];
  if (!text || (last && last.role === "model" && last.text === text)) return;
  parts.port.append({ seq: env.seq, kind: env.kind, role: "warning", text });
  return;
}

export function projectPark(parts: RowParts, _sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  // `Returned` ends a turn (vocabulary v0.3); records written before it end with `Park`,
  // whose reasons read as Returned's (§ K.3).
  const raw = String(payload.reason ?? "");
  const reason = LEGACY_PARK_REASONS[raw] ?? raw;
  const detail = String(payload.detail ?? "");
  parts.store.patch({ parkReason: reason });
  parts.projections.refreshLanguage(); // the turn's measurements are on the record
  // A park with a non-happy reason names its cause. `model_error`
  // is the primary one: the ProducerFailed's `error` field carries
  // the exception (a network hiccup, a 502 from the provider, a
  // schema error). Surface it as a warning row so the user sees
  // WHY the turn ended, not just that it did. `replied` and
  // `interrupted` carry their meaning in the reason and get no detail.
  if (detail) {
    const shaped = summariseModelError(detail);
    parts.port.append({
      seq: parts.port.localSeq(),
      before: env.seq,
      kind: "ModelError",
      role: "warning",
      text: `! model_error: ${shaped}`,
    });
  }
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "park",
    // In a run's pane the topology writes the next message, so it is never the person's turn.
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
    role: "ended",
    text: `session ended (${reason})`,
  });
  // The stream stays open: in a resumed session's record this SessionEnded is history, and
  // the turns after it are still to come. The server ends the stream (an `end` event) when
  // the record's last frame is a RunFinalised; sendTurn reopens it to resume.
  parts.store.patch({ endedReason: reason });
  parts.store.emit(Signal.SESSION_ENDED_LOCAL, { reason });
  return;
}
