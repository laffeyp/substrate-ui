// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The left column's activity tab (sprint 440; design spec r6 §5.1, "every file the session touched,
// newest first (the workspace-wide ACTIVITY)"; roadmap r10 E8): from the session's record, each
// workspace file a call touched, with the turn, seq and tool of its latest touch. Read as the
// inspector's ACTIVITY reads one file (views/file_activity_view.ts): the kernel's read_file,
// edit_file and write_file by their path, and grep by the files its result names; the harness
// drivers' file edits in the shapes web/workspace/file_changes.ts reads, and Claude's Read
// {file_path}; and each FileWritten (a save by hand, a HISTORY step, or a save made before a turn
// was posted). bash names no file it is sure of, so it is left out here. A path outside the
// workspace is left out. No I/O, no state.
//
// Sprint 724: `activityFiles` (above) kept between frames. The left column's
// activity tab lists every workspace file the session's calls touched; `activityFiles` walked the
// whole record and searched from its first envelope for each grep's result, each frame the record
// grew (7 ms of a 193,605-envelope frame,
// runs/packaged/sprint-724/before_editor-activity_193605.log).
//
// The fold reads the pane's envelope array, which grows in place, only from where it stopped, and
// starts over when the controller replaces the array or the workspace changes. A grep's files are
// known from its result, which can arrive after it: the call waits for it, and a file takes the
// touch with the call's own seq, turn and place, so the list is the one `activityFiles` draws over
// the whole array (web/views/__tests__/record_folds.spec.ts checks it after every batch of a
// growing record).

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../controller";
import { harnessFiles, insideWorkspace } from "../workspace/file_changes";
import { recordIndexFor, resultKey, textOf, type RecordIndex } from "./record_index_view";
import { FILE_TOOLS, HISTORY_VIEW, relPath, resultOf, SEND_VIEW, turnOf } from "./workspace_calls";

export interface ActivityFile {
  path: string;
  seq: number;
  turn: number | null;
  tool: string;
  touches: number;
}

/** Every workspace file the record's calls touched, newest touch first. */
export function activityFiles(
  envs: readonly RecordEnvelope[],
  workspace: string | null,
): ActivityFile[] {
  const turn = turnOf(envs);
  const by = new Map<string, ActivityFile>();
  const touch = (path: string | null, e: RecordEnvelope, tool: string) => {
    if (!insideWorkspace(path)) return;
    const was = by.get(path);
    by.set(path, { path, seq: e.seq, turn: turn(e.seq), tool, touches: (was?.touches ?? 0) + 1 });
  };
  for (const e of envs) {
    const tool = String(e.payload.tool ?? "");
    if (e.kind === EnvelopeKind.ToolCall) {
      const args = (e.payload.args as unknown[]) ?? [];
      if (FILE_TOOLS.has(tool)) touch(relPath(args[0], workspace), e, tool);
      else if (tool === "grep") {
        const out = String(resultOf(envs, e)?.payload.output ?? "");
        const files = new Set(
          out
            .split("\n")
            .filter((l) => l.includes(":"))
            .map((l) => relPath(l.split(":")[0], workspace)),
        );
        for (const f of files) touch(f, e, tool);
      }
    } else if (e.kind === EnvelopeKind.HarnessToolCall) {
      const args = (
        e.payload.args && typeof e.payload.args === "object" ? e.payload.args : {}
      ) as Record<string, unknown>;
      const files =
        tool === "Read"
          ? [{ path: typeof args.file_path === "string" ? args.file_path : null }]
          : (harnessFiles(tool, args) ?? []);
      for (const f of files) touch(relPath(f.path, workspace), e, tool);
    } else if (e.kind === EnvelopeKind.FileWritten) {
      touch(
        relPath(e.payload.path, workspace),
        e,
        e.payload.view === HISTORY_VIEW
          ? "history step"
          : e.payload.view === SEND_VIEW
            ? "saved with the message"
            : "saved by hand",
      );
    }
  }
  return Array.from(by.values()).sort((a, b) => b.seq - a.seq);
}

/** A file's touches so far. `first` is where it was first touched: the call's place in the array,
 *  then its place among that call's files; `activityFiles` lists files that share a seq in the
 *  order a map holds them, which is this order. */
interface Entry extends ActivityFile {
  first: [number, number];
}

const before = (a: [number, number], b: [number, number]): boolean =>
  a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
const byRecency = (a: Entry, b: Entry): number =>
  b.seq - a.seq || (before(a.first, b.first) ? -1 : before(b.first, a.first) ? 1 : 0);

/** The workspace files a grep's result names, in the order its lines name them. */
function grepFiles(output: string, workspace: string | null): Set<string | null> {
  return new Set(
    output
      .split("\n")
      .filter((l) => l.includes(":"))
      .map((l) => relPath(l.split(":")[0], workspace)),
  );
}

/** What a FileWritten is called in the list. */
function writtenTool(view: unknown): string {
  if (view === HISTORY_VIEW) return "history step";
  return view === SEND_VIEW ? "saved with the message" : "saved by hand";
}

/** The files a harness call names: Claude's Read by its `file_path`, every other call by the shapes
 * web/workspace/file_changes.ts reads. */
function harnessNamed(e: RecordEnvelope): { path: string | null }[] {
  const tool = textOf(e.payload.tool);
  const args = (
    e.payload.args && typeof e.payload.args === "object" ? e.payload.args : {}
  ) as Record<string, unknown>;
  return tool === "Read"
    ? [{ path: typeof args.file_path === "string" ? args.file_path : null }]
    : (harnessFiles(tool, args) ?? []);
}

export class ActivityView {
  private source: readonly RecordEnvelope[] | null = null;
  private workspace: string | null = null;
  private read = 0;
  private readonly by = new Map<string, Entry>();
  private readonly waiting = new Map<string, { env: RecordEnvelope; at: number }[]>();
  private listed: ActivityFile[] | null = null;

  /** The files the record's calls touched, newest touch first. The same list until an envelope
   * arrives. */
  files(envs: readonly RecordEnvelope[], workspace: string | null): ActivityFile[] {
    const index = recordIndexFor(envs);
    if (envs !== this.source || envs.length < this.read || workspace !== this.workspace)
      this.reset(envs, workspace);
    if (this.read === envs.length && this.listed) return this.listed;
    for (let i = this.read; i < envs.length; i++) this.add(envs[i], i, index);
    this.read = envs.length;
    this.listed = Array.from(this.by.values())
      .sort(byRecency)
      .map(({ path, seq, turn, tool, touches }) => ({ path, seq, turn, tool, touches }));
    return this.listed;
  }

  private reset(envs: readonly RecordEnvelope[], workspace: string | null): void {
    this.by.clear();
    this.waiting.clear();
    this.listed = null;
    this.source = envs;
    this.workspace = workspace;
    this.read = 0;
  }

  private touch(
    path: string | null,
    e: RecordEnvelope,
    tool: string,
    at: [number, number],
    index: RecordIndex,
  ): void {
    if (!insideWorkspace(path)) return;
    const was = this.by.get(path);
    const newest = !was || e.seq >= was.seq;
    const latest = newest
      ? { seq: e.seq, turn: index.turnAt(e.seq), tool }
      : { seq: was.seq, turn: was.turn, tool: was.tool };
    this.by.set(path, {
      path,
      ...latest,
      touches: (was?.touches ?? 0) + 1,
      first: was && !before(at, was.first) ? was.first : at,
    });
  }

  private touchGrep(env: RecordEnvelope, at: number, output: string, index: RecordIndex): void {
    let sub = 0;
    for (const f of grepFiles(output, this.workspace))
      this.touch(f, env, "grep", [at, sub++], index);
  }

  private add(e: RecordEnvelope, i: number, index: RecordIndex): void {
    if (e.kind === EnvelopeKind.ToolCall) this.addCall(e, i, index);
    else if (e.kind === EnvelopeKind.HarnessToolCall) this.addHarness(e, i, index);
    else if (e.kind === EnvelopeKind.FileWritten)
      this.touch(
        relPath(e.payload.path, this.workspace),
        e,
        writtenTool(e.payload.view),
        [i, 0],
        index,
      );
    else if (e.kind === EnvelopeKind.ToolResult) this.land(e, index);
  }

  private addCall(e: RecordEnvelope, i: number, index: RecordIndex): void {
    const tool = textOf(e.payload.tool);
    if (FILE_TOOLS.has(tool)) {
      const args = (e.payload.args as unknown[]) ?? [];
      this.touch(relPath(args[0], this.workspace), e, tool, [i, 0], index);
    } else if (tool === "grep") this.addGrep(e, i, index);
  }

  /** A grep touches the files its result names: now when the result is here, else when it lands. */
  private addGrep(e: RecordEnvelope, i: number, index: RecordIndex): void {
    const res = index.resultAfter(EnvelopeKind.ToolResult, e.payload.call_id, e.seq);
    if (res) {
      this.touchGrep(e, i, textOf(res.payload.output), index);
      return;
    }
    const key = resultKey(EnvelopeKind.ToolResult, e.payload.call_id);
    if (key === null) return;
    const list = this.waiting.get(key);
    if (list) list.push({ env: e, at: i });
    else this.waiting.set(key, [{ env: e, at: i }]);
  }

  private addHarness(e: RecordEnvelope, i: number, index: RecordIndex): void {
    let sub = 0;
    for (const f of harnessNamed(e))
      this.touch(relPath(f.path, this.workspace), e, textOf(e.payload.tool), [i, sub++], index);
  }

  /** A result lands: the greps waiting for it touch the files it names. */
  private land(e: RecordEnvelope, index: RecordIndex): void {
    const key = resultKey(EnvelopeKind.ToolResult, e.payload.call_id);
    const calls = key === null ? undefined : this.waiting.get(key);
    if (!calls || key === null) return;
    this.waiting.delete(key);
    for (const call of calls) this.touchGrep(call.env, call.at, textOf(e.payload.output), index);
  }
}
