// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The rows of a tool call: the call, its streamed progress and its result.

import { TranscriptRole } from "./record_types";
import type { RecordEnvelope } from "./record_types";
import type { RowParts } from "./record_view";

export function projectToolCall(parts: RowParts, _sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  const toolName = payload.tool ? String(payload.tool) : "";
  const callId = payload.call_id ? String(payload.call_id) : "";
  const args = Array.isArray(payload.args)
    ? payload.args.map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
    : [];
  const step = typeof payload.step === "number" ? payload.step : undefined;
  const preview = args.length ? args[0] : "";
  const callKey = callId ? `${callId}@${env.seq}` : "";
  if (callId) parts.view.openCallKey.set(callId, callKey);
  const route = payload.origin === "mcp" ? "mcp" : undefined;
  const name = route ? `${toolName} (mcp)` : toolName;
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: TranscriptRole.Tool,
    text: preview ? `${name} ${preview}` : `call ${name}`,
    toolName,
    callId,
    callKey,
    args,
    toolStep: step,
    toolRoute: route,
  });
  parts.view.replyRowSeq.clear();
  parts.view.thinkingRowSeq.clear();
  if (
    toolName === "delegate" &&
    callId &&
    typeof env.t === "number" &&
    Date.now() / 1000 - env.t < 60
  ) {
    parts.view.delegateCalls.set(callId, env.t - 1);
    void parts.listing.refreshChildren();
  }
  return;
}

export function projectHarnessToolCall(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const toolName = payload.tool ? String(payload.tool) : "";
  const callId = payload.call_id ? String(payload.call_id) : "";
  const route = "harness";
  const raw = payload.args && typeof payload.args === "object" ? payload.args : {};
  const args = Object.entries(raw as Record<string, unknown>).map(
    ([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`,
  );
  const first = Object.values(raw as Record<string, unknown>)[0];
  const preview =
    first === undefined ? "" : typeof first === "string" ? first : JSON.stringify(first);
  const step = typeof payload.step === "number" ? payload.step : undefined;
  const callKey = callId ? `${callId}@${env.seq}` : "";
  if (callId) {
    parts.view.openCallKey.set(callId, callKey);
    parts.view.harnessToolNames.set(callId, toolName);
  }
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: TranscriptRole.Tool,
    text: `${toolName} (${route})${preview ? ` ${preview}` : ""}`,
    toolName,
    callId,
    callKey,
    args,
    toolStep: step,
    toolRoute: route,
  });
  parts.view.replyRowSeq.clear();
  parts.view.thinkingRowSeq.clear();
  return;
}

export function projectHarnessToolResult(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const callId = payload.call_id ? String(payload.call_id) : "";
  const toolName = parts.view.harnessToolNames.get(callId) ?? "";
  const ok = payload.ok !== false;
  const output = typeof payload.output === "string" ? payload.output : "";
  const callKey = parts.view.openCallKey.get(callId) ?? callId;
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: TranscriptRole.Tool,
    text: ok ? `${toolName} → ok` : `${toolName} → err`,
    toolName,
    callId,
    callKey,
    output: ok ? output : "",
    error: ok ? "" : output,
    toolOk: ok,
  });
  return;
}

export function projectToolProgress(
  parts: RowParts,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const callId = payload.call_id ? String(payload.call_id) : "";
  if (!callId) return;
  const key = parts.view.openCallKey.get(callId) ?? callId;
  const chunk = typeof payload.chunk === "string" ? payload.chunk : "";
  const eof = payload.eof === true;
  parts.port.progress(key, chunk, eof);
  return;
}

export function projectToolResult(parts: RowParts, _sessionId: string, env: RecordEnvelope): void {
  const payload = env.payload ?? {};
  const toolName = payload.tool ? String(payload.tool) : "";
  const callId = payload.call_id ? String(payload.call_id) : "";
  {
    const since = parts.view.delegateCalls.get(callId);
    if (since !== undefined) {
      parts.view.delegateCalls.delete(callId);
      void parts.listing.refreshChildren(since);
    }
  }
  const ok = payload.ok !== false;
  const err = payload.error ? String(payload.error) : "";
  const rawOutput = payload.output;
  const output =
    typeof rawOutput === "string"
      ? rawOutput
      : rawOutput === undefined || rawOutput === null
        ? ""
        : JSON.stringify(rawOutput);
  const step = typeof payload.step === "number" ? payload.step : undefined;
  const callKey = parts.view.openCallKey.get(callId) ?? callId;
  if (toolName.startsWith("bash")) void parts.listing.refreshTasks();
  parts.port.append({
    seq: env.seq,
    kind: env.kind,
    role: TranscriptRole.Tool,
    text: ok ? `${toolName} → ok` : `${toolName} → err ${err}`,
    toolName,
    callId,
    callKey,
    output,
    error: err,
    toolOk: ok,
    toolStep: step,
  });
  parts.port.sealProgress(callKey);
  return;
}
