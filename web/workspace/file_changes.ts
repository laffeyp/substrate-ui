// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Workspace file changes and recorded edit tools.

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";

export const EDIT_TOOLS = new Set(["edit_file", "write_file"]);

export const insideWorkspace = (p: string | null): p is string =>
  !!p && !p.startsWith("/") && !p.startsWith("..");

export type Args = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function harnessFiles(
  tool: string,
  args: Args,
): { path: string | null; search: string | null }[] | null {
  const name = tool.replace(/^.*(?:__|-|\.)(?=(edit_file|write_file)$)/, "");
  if (name === "edit_file") return [{ path: str(args.path), search: str(args.search) }];
  if (name === "write_file") return [{ path: str(args.path), search: null }];
  if (tool === "Edit") return [{ path: str(args.file_path), search: str(args.old_string) }];
  if (tool === "MultiEdit") {
    const first = Array.isArray(args.edits) ? (args.edits[0] as Args | undefined) : undefined;
    return [{ path: str(args.file_path), search: first ? str(first.old_string) : null }];
  }
  if (tool === "Write") return [{ path: str(args.file_path), search: null }];
  if (tool === "NotebookEdit") return [{ path: str(args.notebook_path), search: null }];
  if (tool === "edit") return [{ path: str(args.path), search: null }];
  if (tool === "file_change")
    return (Array.isArray(args.changes) ? args.changes : []).map((c) => ({
      path: str((c as Args)?.path),
      search: null,
    }));
  return null;
}

interface FileChangeEnvelope {
  seq: number;
  kind: string;
  payload: Record<string, unknown>;
}

function isResultForCall(call: FileChangeEnvelope, result: FileChangeEnvelope): boolean {
  const callIdentifier = str(call.payload.call_id);
  if (
    callIdentifier === null ||
    result.payload.call_id !== callIdentifier ||
    result.seq <= call.seq
  )
    return false;
  return (
    (call.kind === EnvelopeKind.ToolCall && result.kind === EnvelopeKind.ToolResult) ||
    (call.kind === EnvelopeKind.HarnessToolCall && result.kind === EnvelopeKind.HarnessToolResult)
  );
}

export function changesWorkspaceFile(
  call: FileChangeEnvelope | null | undefined,
  result: FileChangeEnvelope,
): boolean {
  if (result.kind === EnvelopeKind.FileWritten) return true;
  if (!call || !isResultForCall(call, result)) return false;
  const toolName = str(call.payload.tool);
  if (toolName === null) return false;
  return call.kind === EnvelopeKind.ToolCall
    ? EDIT_TOOLS.has(toolName)
    : harnessFiles(toolName, {}) !== null;
}
