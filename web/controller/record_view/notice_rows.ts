// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The rows of the record's notices: background tasks, runs, reports, warnings, compaction.

import type { RecordEnvelope } from "./record_types";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { Signal } from "../../vocabulary/signals.gen";
import { TaskStatus } from "../../vocabulary/statuses.gen";
import type { RowParts } from "./record_view";

export function projectBackgroundTaskEnded(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // A bash background task of this session ended; the model was told too.
  void parts.listing.refreshTasks();
  const id = String(payload.task_id ?? "");
  const how =
    payload.status === TaskStatus.EXITED
      ? `exited ${payload.exit ?? "?"}`
      : `stopped (${String(payload.stopped_because ?? "")})`;
  const cmd = String(payload.command ?? "").slice(0, 80);
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "system",
    text: `task ${id} ${how} · ${cmd}`,
  });
  return;
}

export function projectTopologyRunStarted(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // § Z.1: this session started a run; it returns at once. The shell opens a
  // pane per run session for a run that starts now (`t` within a minute), not for one read
  // back from an older record.
  const runId = String(payload.run_id ?? "");
  const topology = String(payload.topology ?? "");
  const sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "system",
    text: `run ${runId} · ${topology} started · /run stop ${runId} stops it, /run focus ${runId} shows it`,
  });
  parts.store.emit(Signal.RUN_STARTED, { run_id: runId, topology, sessions, t: env.t ?? null });
  void parts.listing.refreshRuns();
  return;
}

export function projectTopologyRunEnded(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const report = (payload.report ?? null) as Record<string, unknown> | null;
  const said = report ? String(report.reply || "").trim() : "";
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "system",
    text: `run ${String(payload.run_id ?? "")} · ${String(payload.topology ?? "")} ended ${String(payload.outcome ?? "")}${said ? ` · ${said.split("\n")[0].slice(0, 160)}` : ""}`,
  });
  void parts.listing.refreshRuns();
  return;
}

export function projectReportWritten(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const files = Array.isArray(payload.files) ? payload.files.length : 0;
  const head = `report · ${String(payload.outcome ?? "")}${payload.branch ? ` · branch ${String(payload.branch)}` : ""} · ${files} file${files === 1 ? "" : "s"}`;
  parts.port.append({ seq: env.seq, kind: env.kind, role: "system", text: head });
  return;
}

export function projectSessionChanged(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // Session vocabulary § P.4: the session's driver, bundle, reminder line or
  // date differs from the record; the model was told the same line beside the message.
  const field = String(payload.field ?? "");
  const text =
    field === "per_turn"
      ? "environment update: the reminder line beside each message changed"
      : `environment update: ${field} changed from ${String(payload.old ?? "") || "(none)"} to ${String(payload.new ?? "") || "(none)"}`;
  parts.port.append({ seq: env.seq, kind: env.kind, role: "system", text });
  return;
}

export function projectSessionWarning(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // SessionWarning names its condition in `kind`; a failed prompt source adds
  // `source_name` and the error in `detail` (session vocabulary § J, § N).
  const fields = [String(payload.kind ?? "warning")];
  if (payload.source_name) fields.push(String(payload.source_name));
  if (payload.detail) fields.push(String(payload.detail));
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "warning",
    text: `warning: ${fields.join(" · ")}`,
  });
  return;
}

export function projectTranscriptCompacted(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // Session vocabulary § D, § S.4: `dropped_seq_range` is one pair, or absent when only
  // tool output was cleared; `cleared_through_seq` is the clearing boundary (v0.7). A record
  // before v0.7 can repeat the same cut on every turn; a cut equal to the last one adds no row.
  const range = Array.isArray(payload.dropped_seq_range) ? payload.dropped_seq_range : null;
  const cleared =
    typeof payload.cleared_through_seq === "number" ? payload.cleared_through_seq : null;
  const cut = JSON.stringify([cleared, range]);
  if (cut === parts.view.lastCompactionCut) return;
  parts.view.lastCompactionCut = cut;
  const fields: string[] = [];
  if (range) fields.push(`earlier turns dropped (seq ${range[0]}–${range[1]})`);
  if (cleared !== null) fields.push(`older tool output cleared (results through seq ${cleared})`);
  if (!fields.length) fields.push("compacted");
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "system",
    text: `— prompt history: ${fields.join("; ")}`,
  });
  return;
}

export function projectInputBuildFailed(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const error = payload.error ? String(payload.error) : "trigger input could not be built";
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "warning",
    text: `! input build failed: ${error}`,
  });
  return;
}

export function projectRunFinalised(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const transcript = parts.store.snapshot().transcript;
  const lastTool = [...transcript].reverse().find((r) => r.kind === EnvelopeKind.ToolCall);
  if (lastTool && lastTool.callId) {
    const hasResult = transcript.some(
      (r) => r.kind === EnvelopeKind.ToolResult && r.callId === lastTool.callId,
    );
    if (!hasResult) {
      parts.port.append({
        seq: parts.port.localSeq(),
        before: env.seq,
        kind: "OrphanedToolCall",
        role: "warning",
        text: `! tool call ${lastTool.toolName ?? "?"} never returned — the run ended`,
      });
    }
  }
  return;
}

export function projectPredicateQuarantined(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // A Trigger's predicate or input builder raised and the kernel quarantined it: the
  // session cannot take that path again this run. Without this row the user would see nothing.
  const trig = String(payload.trigger_id ?? "?");
  const why = payload.error ? String(payload.error) : String(payload.reason ?? "quarantined");
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "warning",
    text: `! trigger ${trig} quarantined: ${why}`,
  });
  return;
}

export function projectProducerEmittedInvalidEvent(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const producer = payload.producer as { kind?: string } | undefined;
  const at = payload.at_path ? ` at ${String(payload.at_path)}` : "";
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: "warning",
    text: `! ${producer?.kind ?? "a producer"} emitted an invalid event${at}: ${String(payload.reason ?? "")}`,
  });
  return;
}
