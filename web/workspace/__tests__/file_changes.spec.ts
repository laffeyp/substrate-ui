// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Workspace file changes classified from recorded calls and results.

import assert from "node:assert/strict";
import { test } from "node:test";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import * as fileChanges from "../file_changes";

interface RecordedEnvelope {
  seq: number;
  kind: string;
  payload: Record<string, unknown>;
}

const { changesWorkspaceFile } = fileChanges as typeof fileChanges & {
  changesWorkspaceFile: (call: RecordedEnvelope | undefined, result: RecordedEnvelope) => boolean;
};

function envelope(seq: number, kind: string, payload: Record<string, unknown>): RecordedEnvelope {
  return { seq, kind, payload };
}

void test("harness Edit and kernel edit_file results count, and read_file does not", () => {
  const harnessEdit = envelope(1, EnvelopeKind.HarnessToolCall, {
    call_id: "harness-edit",
    tool: "Edit",
    args: { file_path: "src/cart.ts", old_string: "a", new_string: "b" },
    step: 0,
    turn_index: 0,
  });
  const harnessResult = envelope(2, EnvelopeKind.HarnessToolResult, {
    call_id: "harness-edit",
    ok: true,
    output: "edited",
  });
  const kernelEdit = envelope(3, EnvelopeKind.ToolCall, {
    call_id: "kernel-edit",
    tool: "edit_file",
    args: ["src/cart.ts", "b", "c"],
    step: 1,
  });
  const kernelResult = envelope(4, EnvelopeKind.ToolResult, {
    call_id: "kernel-edit",
    tool: "edit_file",
    ok: true,
    output: "edited",
  });
  const read = envelope(5, EnvelopeKind.ToolCall, {
    call_id: "read",
    tool: "read_file",
    args: ["src/cart.ts"],
    step: 2,
  });
  const readResult = envelope(6, EnvelopeKind.ToolResult, {
    call_id: "read",
    tool: "read_file",
    ok: true,
    output: "c",
  });

  assert.equal(changesWorkspaceFile(harnessEdit, harnessResult), true);
  assert.equal(changesWorkspaceFile(kernelEdit, kernelResult), true);
  assert.equal(changesWorkspaceFile(read, readResult), false);
});

void test("FileWritten counts without a call", () => {
  const written = envelope(1, EnvelopeKind.FileWritten, {
    path: "src/cart.ts",
    old_text: "c",
    new_text: "d",
    view: "editor",
  });

  assert.equal(changesWorkspaceFile(undefined, written), true);
});

void test("recognized edit tools count even when the recorded attempt failed", () => {
  const write = envelope(1, EnvelopeKind.ToolCall, {
    call_id: "write",
    tool: "write_file",
    args: ["src/cart.ts", "d"],
  });
  const failed = envelope(2, EnvelopeKind.ToolResult, {
    call_id: "write",
    tool: "write_file",
    ok: false,
    error: "denied",
  });
  assert.equal(changesWorkspaceFile(write, failed), true);

  const harnessEdits = [
    ["MultiEdit", { file_path: "src/cart.ts", edits: [{ old_string: "c", new_string: "d" }] }],
    ["mcp__substrate__edit_file", { path: "src/cart.ts", search: "c", replace: "d" }],
    ["file_change", { changes: [{ kind: "update", path: "src/cart.ts" }] }],
  ] as const;

  for (const [tool, args] of harnessEdits) {
    const call = envelope(3, EnvelopeKind.HarnessToolCall, { call_id: tool, tool, args });
    const result = envelope(4, EnvelopeKind.HarnessToolResult, { call_id: tool, ok: false });
    assert.equal(changesWorkspaceFile(call, result), true, tool);
  }
});

void test("unrelated tools, progress, and results without a call do not count", () => {
  const grep = envelope(1, EnvelopeKind.ToolCall, { call_id: "grep", tool: "grep" });
  const grepResult = envelope(2, EnvelopeKind.ToolResult, {
    call_id: "grep",
    tool: "grep",
    ok: true,
  });
  const edit = envelope(3, EnvelopeKind.ToolCall, { call_id: "edit", tool: "edit_file" });
  const progress = envelope(4, EnvelopeKind.ToolProgress, { call_id: "edit", chunk: "editing" });
  const result = envelope(5, EnvelopeKind.ToolResult, { call_id: "edit", tool: "edit_file" });
  const harnessResult = envelope(6, EnvelopeKind.HarnessToolResult, { call_id: "edit" });

  assert.equal(changesWorkspaceFile(grep, grepResult), false);
  assert.equal(changesWorkspaceFile(edit, progress), false);
  assert.equal(changesWorkspaceFile(undefined, result), false);
  assert.equal(changesWorkspaceFile(undefined, harnessResult), false);
  assert.equal(changesWorkspaceFile(progress, result), false);
});

void test("a result must follow its call and match its call ID and envelope family", () => {
  const call = envelope(2, EnvelopeKind.HarnessToolCall, { call_id: "edit", tool: "Edit" });
  const earlier = envelope(1, EnvelopeKind.HarnessToolResult, { call_id: "edit" });
  const different = envelope(3, EnvelopeKind.HarnessToolResult, { call_id: "other" });
  const kernel = envelope(4, EnvelopeKind.ToolResult, { call_id: "edit", tool: "edit_file" });
  const unidentified = envelope(5, EnvelopeKind.HarnessToolCall, { tool: "Edit" });
  const unidentifiedResult = envelope(6, EnvelopeKind.HarnessToolResult, {});

  assert.equal(changesWorkspaceFile(call, earlier), false);
  assert.equal(changesWorkspaceFile(call, different), false);
  assert.equal(changesWorkspaceFile(call, kernel), false);
  assert.equal(changesWorkspaceFile(unidentified, unidentifiedResult), false);
});
