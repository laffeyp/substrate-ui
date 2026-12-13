// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The session's edits the editor follows (sprints 431, 432; roadmap 2026-11-09-code-editor r10, E7;
// D93): the file-editing calls on the record after a given seq, each with the files it changes and
// its result when it has come. No I/O, no state.
//
// The calls, as the kernel writes them (substrate adapters/harness_streams.py; session vocabulary §
// Q):
//   - kernel ToolCall: edit_file [path, search, replace], write_file [path, text];
//   - HarnessToolCall, args by name:
//       Substrate's own tools through MCP: edit_file {path, search, replace}, write_file {path,
//       text};
//         an MCP name may carry its server (`<server>-<tool>`, `<server>.<tool>`,
//         `mcp__<server>__<tool>`);
//       Claude (ClaudeStreamParser passes its tool_use through): Write {file_path, content},
//         Edit {file_path, old_string, new_string}, MultiEdit {file_path, edits}, NotebookEdit
//         {notebook_path};
//       Cursor (CursorStreamParser names a call by its `<name>ToolCall`): edit {path,
//       streamContent}; Codex (CodexJsonParser): file_change {changes: [{kind, path}]}, which may
//       arrive only completed
//         (its call and result together) and names no text.
// The text a call replaces is kept where the call names it (search, old_string); else the whole
// file.
//
// Sprint 724: `followItems` (below) kept between frames. The editor's follow reads the
// pane's envelope array, which grows in place, a frame at a time; `followItems` walked all of it
// and looked up each call's result from the first envelope, each frame (0.76 ms of a
// 193,605-envelope frame, runs/packaged/sprint-724/before_editor_193605.log). The fold reads the
// envelopes appended since it last read, holds a call that has no result yet until one arrives, and
// hands over each item once when it is new and once when its result lands (`take`), in the order of
// the calls. `items()` is what `followItems` returns over the whole array
// (web/views/__tests__/record_folds.spec.ts). It starts over when the controller replaces the
// array.

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../controller";
import { EDIT_TOOLS, harnessFiles, insideWorkspace, type Args } from "../workspace/file_changes";
import { recordIndexFor, resultKey, textOf, type RecordIndex } from "./record_index_view";
import { relPath } from "./workspace_calls";

export interface FollowFile {
  path: string;
  search: string | null;
}
export interface FollowItem {
  /** The call's seq: EDITOR_FOLLOW_MARKED's, and its resolution's (S10). */
  callSeq: number;
  tool: string;
  files: FollowFile[];
  resultSeq: number | null;
  ok: boolean | null;
}

/** A call's result: the first result of its kind after it with its call_id (ids repeat per turn).
 */
function resultFor(
  envs: readonly RecordEnvelope[],
  call: RecordEnvelope,
  kind: string,
): RecordEnvelope | undefined {
  return envs.find(
    (e) => e.kind === kind && e.seq > call.seq && e.payload.call_id === call.payload.call_id,
  );
}

export function followItems(
  envs: readonly RecordEnvelope[],
  workspace: string | null,
  afterSeq: number,
): FollowItem[] {
  const out: FollowItem[] = [];
  for (const e of envs) {
    if (e.seq <= afterSeq) continue;
    let files: { path: string | null; search: string | null }[] | null;
    let resultKind: string;
    const tool = String(e.payload.tool);
    if (e.kind === EnvelopeKind.ToolCall) {
      if (!EDIT_TOOLS.has(tool)) continue;
      const args = (e.payload.args as unknown[]) ?? [];
      files = [
        {
          path: relPath(args[0], workspace),
          search: tool === "edit_file" ? String(args[1] ?? "") : null,
        },
      ];
      resultKind = EnvelopeKind.ToolResult;
    } else if (e.kind === EnvelopeKind.HarnessToolCall) {
      const args = (
        e.payload.args && typeof e.payload.args === "object" ? e.payload.args : {}
      ) as Args;
      files =
        harnessFiles(tool, args)?.map((f) => ({
          path: relPath(f.path, workspace),
          search: f.search,
        })) ?? null;
      resultKind = EnvelopeKind.HarnessToolResult;
    } else continue;
    const kept = (files ?? []).filter((f): f is FollowFile => insideWorkspace(f.path));
    if (!kept.length) continue; // not a file edit, or outside the workspace
    const res = resultFor(envs, e, resultKind);
    out.push({
      callSeq: e.seq,
      tool,
      files: kept,
      resultSeq: res ? res.seq : null,
      ok: res ? res.payload.ok !== false : null,
    });
  }
  return out;
}

/** What an edit call changes: its tool, the workspace files it names and the kind of result it
 *  waits for; null for a call that is not a file edit or names no workspace file. */
interface EditCall {
  tool: string;
  files: FollowFile[];
  resultKind: string;
}

function kernelCall(
  e: RecordEnvelope,
  workspace: string | null,
): { tool: string; files: { path: string | null; search: string | null }[] } | null {
  const tool = String(e.payload.tool);
  if (!EDIT_TOOLS.has(tool)) return null;
  const args = (e.payload.args as unknown[]) ?? [];
  return {
    tool,
    files: [
      { path: relPath(args[0], workspace), search: tool === "edit_file" ? textOf(args[1]) : null },
    ],
  };
}

function harnessCall(
  e: RecordEnvelope,
  workspace: string | null,
): { tool: string; files: { path: string | null; search: string | null }[] } {
  const tool = String(e.payload.tool);
  const args = (e.payload.args && typeof e.payload.args === "object" ? e.payload.args : {}) as Args;
  return {
    tool,
    files:
      harnessFiles(tool, args)?.map((f) => ({
        path: relPath(f.path, workspace),
        search: f.search,
      })) ?? [],
  };
}

function editCall(e: RecordEnvelope, workspace: string | null): EditCall | null {
  const call =
    e.kind === EnvelopeKind.ToolCall
      ? kernelCall(e, workspace)
      : e.kind === EnvelopeKind.HarnessToolCall
        ? harnessCall(e, workspace)
        : null;
  if (call === null) return null;
  const files = call.files.filter((f): f is FollowFile => insideWorkspace(f.path));
  if (!files.length) return null; // not a file edit, or outside the workspace
  return {
    tool: call.tool,
    files,
    resultKind:
      e.kind === EnvelopeKind.ToolCall ? EnvelopeKind.ToolResult : EnvelopeKind.HarnessToolResult,
  };
}

const isResult = (e: RecordEnvelope): boolean =>
  e.kind === EnvelopeKind.ToolResult || e.kind === EnvelopeKind.HarnessToolResult;

export class FollowView {
  private source: readonly RecordEnvelope[] | null = null;
  private read = 0;
  private readonly all = new Map<number, FollowItem>();
  private readonly waiting = new Map<string, FollowItem[]>();

  constructor(
    private readonly workspace: string | null,
    private readonly afterSeq: number,
  ) {}

  /** The items new or resolved since the last call, in the order of their calls. */
  take(envs: readonly RecordEnvelope[]): FollowItem[] {
    const index = recordIndexFor(envs);
    if (envs !== this.source || envs.length < this.read) {
      this.all.clear();
      this.waiting.clear();
      this.source = envs;
      this.read = 0;
    }
    const touched = new Set<FollowItem>();
    for (let i = this.read; i < envs.length; i++) this.add(envs[i], index, touched);
    this.read = envs.length;
    return Array.from(touched).sort((a, b) => a.callSeq - b.callSeq);
  }

  /** Every item, as `followItems` lists them. */
  items(): FollowItem[] {
    return Array.from(this.all.values()).sort((a, b) => a.callSeq - b.callSeq);
  }

  private add(e: RecordEnvelope, index: RecordIndex, touched: Set<FollowItem>): void {
    if (isResult(e)) this.land(e, touched);
    else if (e.seq > this.afterSeq) this.open(e, index, touched);
  }

  /** A result lands: every item of its call id and kind that was waiting for one takes it. */
  private land(e: RecordEnvelope, touched: Set<FollowItem>): void {
    const key = resultKey(e.kind, e.payload.call_id);
    const items = key === null ? undefined : this.waiting.get(key);
    if (!items || key === null) return;
    this.waiting.delete(key);
    for (const item of items) {
      item.resultSeq = e.seq;
      item.ok = e.payload.ok !== false;
      touched.add(item);
    }
  }

  private open(e: RecordEnvelope, index: RecordIndex, touched: Set<FollowItem>): void {
    const call = editCall(e, this.workspace);
    if (call === null) return;
    const res = index.resultAfter(call.resultKind, e.payload.call_id, e.seq);
    const item: FollowItem = {
      callSeq: e.seq,
      tool: call.tool,
      files: call.files,
      resultSeq: res ? res.seq : null,
      ok: res ? res.payload.ok !== false : null,
    };
    this.all.set(item.callSeq, item);
    touched.add(item);
    if (res) return;
    const key = resultKey(call.resultKind, e.payload.call_id);
    if (key === null) return;
    const list = this.waiting.get(key);
    if (list) list.push(item);
    else this.waiting.set(key, [item]);
  }
}
