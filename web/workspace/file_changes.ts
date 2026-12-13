// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

/** The kernel tools that change a file (substrate topologies/tool_loop/tools.py `_edit_file`,
 * `_write_file`). */
export const EDIT_TOOLS = new Set(["edit_file", "write_file"]);

export const insideWorkspace = (p: string | null): p is string =>
  !!p && !p.startsWith("/") && !p.startsWith("..");

export type Args = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** The files a harness call changes, or null when it is not a file edit. */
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
