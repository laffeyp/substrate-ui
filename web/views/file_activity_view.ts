// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the editor's inspector draws for one file, derived from the session's record (sprint 421;
// roadmap 2026-11-09-code-editor r8, E6; spec r6 §5 "Code", §5.0; frame 24a). No I/O, no state.
//   wrote it, from ToolCall arguments (read_file, edit_file, write_file by their path; grep, bash
//   by a text match), with a gist (24a: "edit_file · +2 −1", "read_file · 312 lines", `grep "price"
//   · 6 matches`).

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../controller";
import { lines, linesText } from "./line_diff";
import { FILE_TOOLS, readResult, relPath, resultOf, turnOf } from "./workspace_calls";

export interface ActivityRow {
  seq: number;
  turn: number | null;
  tool: string;
  gist: string;
}

/** One call's row in a file's ACTIVITY, or null when the call does not touch the file. `res` is the
 * call's result, when it has come. */
export function activityRow(
  e: RecordEnvelope,
  path: string,
  workspace: string | null,
  res: RecordEnvelope | undefined,
  turn: number | null,
): ActivityRow | null {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const tool = String(e.payload.tool);
  const args = (e.payload.args as unknown[]) ?? [];
  let gist: string | null = null;
  if (FILE_TOOLS.has(tool)) {
    if (relPath(args[0], workspace) !== path) return null;
    if (res && res.payload.ok === false) gist = `${tool} · failed`;
    else if (tool === "read_file") {
      const r = readResult(String(res?.payload.output ?? ""));
      gist =
        r.first > 1
          ? `${tool} · lines ${r.first}–${r.first + r.count - 1}`
          : `${tool} · ${linesText(r.count)}`;
    } else if (tool === "edit_file")
      gist = `${tool} · +${lines(String(args[2] ?? ""))} −${lines(String(args[1] ?? ""))}`;
    else gist = `${tool} · ${linesText(lines(String(args[1] ?? "")))}`;
  } else if (tool === "grep") {
    // grep's result lists its matches by file (`path:line:text`): the matches in this file (24a:
    // `grep "price" · 6 matches`).
    const hits = String(res?.payload.output ?? "")
      .split("\n")
      .filter((l) => relPath(l.split(":")[0], workspace) === path).length;
    if (!hits) return null;
    gist = `grep "${String(args[0] ?? "")}" · ${hits} match${hits === 1 ? "" : "es"}`;
  } else if (tool === "bash") {
    // A text match, labelled as one: the command names the file (roadmap r4: ACTIVITY lists bash by
    // text match).
    const text = args.map(String).join(" ");
    if (!text.includes(path) && !text.includes(name)) return null;
    gist = `bash ${String(args[0] ?? "").slice(0, 40)} · text match`;
  } else return null;
  return { seq: e.seq, turn, tool, gist };
}

export function fileActivity(
  envs: readonly RecordEnvelope[],
  path: string,
  workspace: string | null,
): ActivityRow[] {
  const turn = turnOf(envs);
  const rows: ActivityRow[] = [];
  for (const e of envs) {
    if (e.kind !== EnvelopeKind.ToolCall) continue;
    const row = activityRow(e, path, workspace, resultOf(envs, e), turn(e.seq));
    if (row) rows.push(row);
  }
  return rows.reverse();
}

/** INFO's type line: the language by extension, as 24a writes it ("TypeScript (by extension)"). */
/** INFO's `type` (sprint 472): the file's language as the editor highlights it, or its extension,
 * or plain text. */
export function fileType(path: string, language: string | null): string {
  if (language) return language;
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.includes(".")
    ? `.${name.slice(name.lastIndexOf(".") + 1).toLowerCase()} file`
    : "plain text";
}
