// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The rows of a tool call: the call, its streamed progress and its result.

import type { RecordEnvelope } from "./record_types";
import type { RowHost } from "../host";
import type { RecordView } from "./record_view";

export function projectToolCall(
  host: RowHost,
  state: RecordView,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // Carry the tool name, call_id, args, and step
  // onto the row so the shell can preview the first arg and
  // open the card without a second envelope walk.
  const toolName = payload.tool ? String(payload.tool) : "";
  const callId = payload.call_id ? String(payload.call_id) : "";
  const args = Array.isArray(payload.args)
    ? payload.args.map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
    : [];
  const step = typeof payload.step === "number" ? payload.step : undefined;
  const preview = args.length ? args[0] : "";
  const callKey = callId ? `${callId}@${env.seq}` : "";
  if (callId) state.openCallKey.set(callId, callKey);
  // A harness driver's call to Substrate's tools over MCP is Substrate's own
  // ToolCall with origin `mcp`; the row says so.
  const route = payload.origin === "mcp" ? "mcp" : undefined;
  const name = route ? `${toolName} (mcp)` : toolName;
  host.appendTranscript({
    seq: env.seq,
    kind: env.kind,
    role: "tool",
    text: preview ? `${name} ${preview}` : `call ${name}`,
    toolName,
    callId,
    callKey,
    args,
    toolStep: step,
    toolRoute: route,
  });
  state.replyRowSeq.clear();
  state.thinkingRowSeq.clear();
  // A delegate call made now (not read back from an old record) opens its
  // children's panes as they start.
  if (
    toolName === "delegate" &&
    callId &&
    typeof env.t === "number" &&
    Date.now() / 1000 - env.t < 60
  ) {
    state.delegateCalls.set(callId, env.t - 1); // a second's slack for clock rounding
    void host.refreshChildren();
  }
  return;
}

export function projectHarnessToolCall(
  host: RowHost,
  state: RecordView,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // A harness driver's call to its OWN tool inside one model step,
  // read from its stream. Same card as a ToolCall; the row says `(harness)`.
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
    state.openCallKey.set(callId, callKey);
    state.harnessToolNames.set(callId, toolName);
  }
  host.appendTranscript({
    seq: env.seq,
    kind: env.kind,
    role: "tool",
    text: `${toolName} (${route})${preview ? ` ${preview}` : ""}`,
    toolName,
    callId,
    callKey,
    args,
    toolStep: step,
    toolRoute: route,
  });
  state.replyRowSeq.clear();
  state.thinkingRowSeq.clear();
  return;
}

export function projectHarnessToolResult(
  host: RowHost,
  state: RecordView,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  const callId = payload.call_id ? String(payload.call_id) : "";
  const toolName = state.harnessToolNames.get(callId) ?? "";
  const ok = payload.ok !== false;
  const output = typeof payload.output === "string" ? payload.output : "";
  const callKey = state.openCallKey.get(callId) ?? callId;
  host.appendTranscript({
    seq: env.seq,
    kind: env.kind,
    role: "tool",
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
  host: RowHost,
  state: RecordView,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // Append a chunk under the ToolCall row's card.
  // The chunk may be empty on eof (marker only). Outside a batch drain, a fresh
  // progressByCallId map is built so a re-render follows.
  const callId = payload.call_id ? String(payload.call_id) : "";
  if (!callId) return;
  const key = state.openCallKey.get(callId) ?? callId;
  const chunk = typeof payload.chunk === "string" ? payload.chunk : "";
  const eof = payload.eof === true;
  host.progress(key, chunk, eof);
  return;
}

export function projectToolResult(
  host: RowHost,
  state: RecordView,
  _sessionId: string,
  env: RecordEnvelope,
): void {
  const payload = env.payload ?? {};
  // Carry the output/error onto the row. The
  // matching ToolCall row is looked up by call_id at render.
  const toolName = payload.tool ? String(payload.tool) : "";
  const callId = payload.call_id ? String(payload.call_id) : "";
  {
    const since = state.delegateCalls.get(callId);
    if (since !== undefined) {
      state.delegateCalls.delete(callId);
      void host.refreshChildren(since);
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
  const callKey = state.openCallKey.get(callId) ?? callId;
  // a bash call may start a background task
  if (toolName.startsWith("bash")) void host.refreshTasks();
  host.appendTranscript({
    seq: env.seq,
    kind: env.kind,
    role: "tool",
    text: ok ? `${toolName} → ok` : `${toolName} → err ${err}`,
    toolName,
    callId,
    callKey,
    output,
    error: err,
    toolOk: ok,
    toolStep: step,
  });
  // Seal any ToolProgress stream for this callId — the paired
  // ToolResult is the definitive close, regardless of whether the
  // tool emitted an explicit eof=true chunk.
  host.sealProgress(callKey);
  return;
}
