// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// read_file's result is the kernel's numbered window (`<n>\t<line>`, a `… N more line(s)` marker
// when cut; substrate/topologies/tool_loop/tools.py `_read_file`): only a whole read is the file's
// text. The kernel's tool names come from the record itself; kinds come from envelope_kinds.gen.ts.

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../controller";

/** A HISTORY step (sprint 429): a save with this view moves the lit row and adds no row. */
export const HISTORY_VIEW = "history";
/** A save made before a turn was posted (sprint 444; roadmap r13 E10.0): a hand edit, listed like
 * any save. */
export const SEND_VIEW = "send";

export const FILE_TOOLS = new Set(["read_file", "edit_file", "write_file"]);

/** A read_file result: its numbered lines, and the file's text when the window is the whole file.
 */
export function readResult(output: string): { count: number; first: number; text: string | null } {
  if (output === "(file is empty)") return { count: 0, first: 1, text: "" };
  const rows = output.split("\n");
  const cut = rows.length > 0 && rows[rows.length - 1].startsWith("… ");
  const body: string[] = [];
  let first = 0;
  for (const row of cut ? rows.slice(0, -1) : rows) {
    const m = /^(\d+)\t(.*)$/.exec(row);
    if (!m) return { count: 0, first: 0, text: null };
    if (!first) first = Number(m[1]);
    body.push(m[2]);
  }
  return { count: body.length, first, text: !cut && first === 1 ? body.join("\n") + "\n" : null };
}

/** A tool's path argument as the workspace names it: relative, no "./", the workspace's own prefix
 * gone. */
export function relPath(arg: unknown, workspace: string | null): string | null {
  if (typeof arg !== "string" || !arg) return null;
  let p = arg;
  if (workspace && p.startsWith(workspace.replace(/\/$/, "") + "/"))
    p = p.slice(workspace.replace(/\/$/, "").length + 1);
  while (p.startsWith("./")) p = p.slice(2);
  return p;
}

/** Turn index of each seq: the last UserMessage before it. */
export function turnOf(envs: readonly RecordEnvelope[]): (seq: number) => number | null {
  const marks = envs
    .filter((e) => e.kind === EnvelopeKind.UserMessage)
    .map((e) => ({ seq: e.seq, turn: Number(e.payload.turn_index) }));
  return (seq) => {
    let t: number | null = null;
    for (const m of marks) {
      if (m.seq <= seq) t = m.turn;
      else break;
    }
    return t;
  };
}

/** A call's result: the first ToolResult after it with its call_id. The kernel numbers call ids per
 *  turn (`c1`, `c2`, …), so the same id comes back in every turn (sprint 431, found by
 *  editor_follow). */
export function resultOf(
  envs: readonly RecordEnvelope[],
  call: RecordEnvelope,
): RecordEnvelope | undefined {
  return envs.find(
    (e) =>
      e.kind === EnvelopeKind.ToolResult &&
      e.seq > call.seq &&
      e.payload.call_id === call.payload.call_id,
  );
}
