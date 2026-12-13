// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One Axis B flow per tool in the tool_loop suite. Every prompt is a
// one-liner that names the tool explicitly. Substrate feeds the
// model every tool's schema at boot, so the model can just pick.
// UI sprint 107: the file tools work in the session's workspace (inside the gate's temp home).
// "Any file you can reach" sent a model to glob "/", and edit/write wrote into the real /tmp.

import { makeToolFlow } from "../flows/tool_coverage_flow";
import type { Flow } from "../flows/flow";
import { flow as toolDelegateMany } from "./tool_delegate_many";

export const TOOL_FLOWS: Flow[] = [
  makeToolFlow({
    tool: "add",
    prompt:
      "Please demonstrate the `add` tool by calling it once with two integers and report what came back.",
  }),
  makeToolFlow({
    tool: "mul",
    prompt:
      "Please demonstrate the `mul` tool by calling it once with two integers and report what came back.",
  }),
  makeToolFlow({
    tool: "read_file",
    prompt:
      "Please demonstrate the `read_file` tool by calling it once on a file in your workspace (write a short one with `write_file` first if the workspace is empty) and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "list_dir",
    prompt:
      "Please demonstrate the `list_dir` tool by calling it once on your workspace directory and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "glob",
    prompt:
      "Please demonstrate the `glob` tool by calling it once with a pattern inside your workspace and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "grep",
    prompt:
      "Please demonstrate the `grep` tool by calling it once for a plausible pattern in your workspace (write a short file with `write_file` first if the workspace is empty) and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "web_fetch",
    prompt:
      "Please demonstrate the `web_fetch` tool by calling it once on any public URL and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "edit_file",
    prompt:
      "Please demonstrate the `edit_file` tool by creating and editing a file in your workspace, then report what changed.",
  }),
  makeToolFlow({
    tool: "write_file",
    prompt:
      "Please demonstrate the `write_file` tool by writing a short file in your workspace and report what you wrote.",
  }),
  makeToolFlow({
    tool: "bash",
    prompt:
      "Please demonstrate the `bash` tool by running a short read-only command (like `pwd` or `date`) and report what came back.",
  }),
  // UI sprint 106: the sprint 103 background tools had no flow.
  makeToolFlow({
    tool: "bash_output",
    prompt:
      "Please demonstrate the `bash_output` tool: first start `sleep 1; echo READY` with the `bash` tool and run_in_background true, then call `bash_output` once with the task_id it returned, and report what came back.",
  }),
  makeToolFlow({
    tool: "bash_stop",
    prompt:
      "Please demonstrate the `bash_stop` tool: first start `sleep 120` with the `bash` tool and run_in_background true, then call `bash_stop` once with the task_id it returned, and report what came back.",
  }),
  makeToolFlow({
    tool: "bash_tasks",
    prompt:
      "Please demonstrate the `bash_tasks` tool: first start `sleep 1` with the `bash` tool and run_in_background true, then call `bash_tasks` once and report what came back.",
  }),
  makeToolFlow({
    tool: "inspect_record",
    prompt:
      "Please demonstrate the `inspect_record` tool by inspecting any substrate record you can find and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "list_records",
    prompt:
      "Please demonstrate the `list_records` tool by calling it once and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "list_sessions",
    prompt:
      "Please demonstrate the `list_sessions` tool by calling it once and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "list_topologies",
    prompt:
      "Please demonstrate the `list_topologies` tool by calling it once and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "list_applications",
    prompt:
      "Please demonstrate the `list_applications` tool by calling it once and report a summary of what came back.",
  }),
  makeToolFlow({
    tool: "run_topology",
    prompt:
      "Please demonstrate the `run_topology` tool by calling it once to launch any short topology and report what came back.",
    turnTimeoutMs: 600_000,
  }),
  makeToolFlow({
    tool: "run_topology_poll",
    prompt:
      "Please demonstrate the `run_topology_poll` tool by calling it once to poll any active run and report what came back.",
    turnTimeoutMs: 600_000,
  }),
  makeToolFlow({
    tool: "delegate",
    prompt:
      "You must not answer this yourself. Call the `delegate` tool once with a small sub-task for a child agent (for example: ask the child to compute 17 * 23 using its own tools). Wait for the child's ToolResult, then report the child agent's answer verbatim.",
    turnTimeoutMs: 600_000,
  }),
  toolDelegateMany,
];
