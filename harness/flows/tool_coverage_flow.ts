// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Shared factory for Axis B tool-coverage flows. Each tool flow opens
// a real-model session on the full toolset, prompts the model to
// demonstrate one specific tool, waits for the paired ToolCall +
// ToolResult envelopes to land, verifies them, ends the session.
//
// Substrate is self-describing: the model sees every tool's schema at
// boot, so a one-line prompt is enough to induce the call.

import { RunController } from "../../web/controller/run_controller";
import { NodeSubstrateClient } from "./node_substrate_client";
import { pickRealDriver } from "./driver_choice";
import type { Flow, EmittedRecord, Defect, FlowContext } from "./flow";

interface ToolFlowConfig {
  tool: string;
  prompt: string;
  turnTimeoutMs?: number;
}

const DEFAULT_TURN_TIMEOUT_MS = 300_000;

export function makeToolFlow(cfg: ToolFlowConfig): Flow {
  const timeout = cfg.turnTimeoutMs ?? DEFAULT_TURN_TIMEOUT_MS;
  return {
    name: `tool_${cfg.tool}`,
    declared: [
      "SESSION_OPEN_REQUESTED",
      "SESSION_OPEN_ACKED",
      "TURN_SUBMITTED",
      "STREAM_BATCH_FOLDED",
      "TURN_PARKED",
    ],
    async run(ctx: FlowContext): Promise<{ emitted: EmittedRecord[]; defects: Defect[] }> {
      const client = new NodeSubstrateClient(ctx.server.baseUrl);
      const controller = new RunController(client);
      const emitted: EmittedRecord[] = [];
      controller.onEvent((ev) => emitted.push({ tag: ev.tag, payload: ev.payload }));

      const driver = await pickRealDriver(ctx.server.baseUrl);
      await controller.loadDriverRoster();
      controller.pickDriver(driver);
      await controller.openSession({ driver });

      await controller.sendTurn(cfg.prompt);
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        if (controller.snapshot().parkReason) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      const snap = controller.snapshot();

      const defects: Defect[] = [];
      if (!snap.parkReason) {
        defects.push({
          category: "no_park_within_deadline",
          observed: `no Park after ${timeout}ms on driver ${driver}`,
          expected: `TURN_PARKED for tool demonstration`,
          reproduces: false,
          severity: "medium",
        });
      }

      // Verify the ToolCall + ToolResult envelope pair landed in the
      // transcript. We read the snapshot's transcript (sprint 532: the
      // folded envelopes are summarised per frame as STREAM_BATCH_FOLDED,
      // not one record per envelope, so the snapshot is the row source).
      const toolCalls = snap.transcript.filter((r) => r.kind === "ToolCall");
      const toolResults = snap.transcript.filter((r) => r.kind === "ToolResult");
      const calledOurTool = toolCalls.some((r) => {
        const name = (r as unknown as { toolName?: string }).toolName;
        return name === cfg.tool;
      });
      if (!calledOurTool) {
        const called =
          toolCalls
            .map((r) => (r as unknown as { toolName?: string }).toolName || "?")
            .join(", ") || "(none)";
        defects.push({
          category: "wrong_tool_called",
          observed: `model called: ${called}`,
          expected: `at least one ToolCall with tool_name=${cfg.tool}`,
          reproduces: false,
          severity: "high",
        });
      }
      if (toolResults.length === 0) {
        defects.push({
          category: "no_tool_result",
          observed: "no ToolResult envelope",
          expected: "paired ToolResult follows every ToolCall",
          reproduces: false,
          severity: "high",
        });
      }
      // The `[object Object]` render defect (finding 40) surfaces on
      // dict-shaped tool outputs. Guard for it explicitly here.
      for (const row of snap.transcript) {
        const s =
          typeof (row as unknown as { text?: unknown }).text === "string"
            ? (row as { text: string }).text
            : "";
        if (s.includes("[object Object]")) {
          defects.push({
            category: "object_object_tool_row",
            observed: `tool row rendered "[object Object]"`,
            expected: "the tool's structured output rendered as text",
            reproduces: false,
            severity: "high",
          });
        }
      }

      await controller.endSession(`shakeout_tool_${cfg.tool}_done`);
      const endDeadline = Date.now() + 8000;
      while (Date.now() < endDeadline) {
        if (controller.snapshot().sessionId === null) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      controller.disconnect();
      return { emitted, defects };
    },
  };
}
