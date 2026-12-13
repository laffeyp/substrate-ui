// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 724: `followItems` (derive/follow.ts) kept between frames. The editor's follow reads the
// pane's envelope array, which grows in place, a frame at a time; `followItems` walked all of it
// and looked up each call's result from the first envelope, each frame (0.76 ms of a
// 193,605-envelope frame, runs/packaged/sprint-724/before_editor_193605.log). The fold reads the
// envelopes appended since it last read, holds a call that has no result yet until one arrives, and
// hands over each item once when it is new and once when its result lands (`take`), in the order of
// the calls. `items()` is what `followItems` returns over the whole array
// (web/app/__tests__/record_folds.spec.ts). It starts over when the controller replaces the array.

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../../controller/record_view/record_types";
import { EDIT_TOOLS, harnessFiles, insideWorkspace, type Args } from "../../workspace/file_changes";
import { type FollowFile, type FollowItem } from "./follow";
import { relPath } from "./inspector";
import { recordIndexFor, resultKey, textOf, type RecordIndex } from "./record_index";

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

export class FollowFold {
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
