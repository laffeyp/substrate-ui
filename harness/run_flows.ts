#!/usr/bin/env npx tsx
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Shakeout runner. Walks every flow, runs each N times, writes a
// report. Owns the server.

import { ServerHandle, BASE_URL } from "./flows/test_server";
import { shakeoutOutDir } from "./library/run_folder";
import type { Flow, EmittedRecord, Defect } from "./flows/flow";
import { assembleFullReport, writeReport, printSummary, exitCodeFor } from "./flows/flow_report";
import type { RunResult, FlowResult } from "./flows/flow_report";
import { gateIndex } from "./gate_index";
import { join } from "node:path";

const RUNS_PER_FLOW = Number(process.env.SHAKEOUT_RUNS || "5");
// Axis A (set "flows"): the session controller against the shakeout's own server (an ephemeral
//   port), on the deterministic driver unless SHAKEOUT_DRIVER names one (flows/driver_choice.ts
//   sessionDriver).
// Axis B (set "flows-tools"): real-model tool flows against the same server; opt in with
//   SHAKEOUT_AXIS=AB.
// Axis C (set "flows-electron"): Electron flows that spawn their own Electron+server pair per run;
//   opt in with SHAKEOUT_AXIS=AC. The browser (Chrome) flows were retired on 2026-10-08 (lens-audit
//   ledger, sprint 108).
const AXIS_ONLY = process.env.SHAKEOUT_AXIS || "A";
const AXIS_SETS: [string, string][] = [
  ["A", "flows"],
  ["B", "flows-tools"],
  ["C", "flows-electron"],
];

interface FlowModule {
  flow?: Flow;
  TOOL_FLOWS?: Flow[];
}

async function flowsOfEntry(path: string): Promise<Flow[]> {
  const loaded = (await import(join(__dirname, "..", path))) as FlowModule;
  const flows = loaded.TOOL_FLOWS ?? (loaded.flow ? [loaded.flow] : undefined);
  if (!flows) throw new Error(`${path} is in a flow set and exports neither flow nor TOOL_FLOWS`);
  return flows;
}

async function flowsOfAxes(): Promise<Flow[]> {
  const flows: Flow[] = [];
  for (const [axis, setName] of AXIS_SETS) {
    if (!AXIS_ONLY.includes(axis)) continue;
    for (const entry of gateIndex.filter((candidate) => candidate.sets.includes(setName))) {
      flows.push(...(await flowsOfEntry(entry.path)));
    }
  }
  return flows;
}

// SHAKEOUT_FLOWS=name,name runs only the named flows (UI sprint 097: targeted reruns).
const ONLY = (process.env.SHAKEOUT_FLOWS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const FLOW_TIMEOUT_MS = Number(process.env.SHAKEOUT_FLOW_TIMEOUT_MS || "900000");

async function runOne(flow: Flow, server: ServerHandle, runIndex: number): Promise<RunResult> {
  const start = Date.now();
  let emitted: EmittedRecord[] = [];
  let defects: Defect[] = [];
  let ok = true;
  let reason: string | undefined;
  try {
    const out = await Promise.race([
      flow.run({ server, runIndex }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`flow watchdog: ${FLOW_TIMEOUT_MS}ms`)), FLOW_TIMEOUT_MS),
      ),
    ]);
    emitted = out.emitted;
    defects = out.defects;
  } catch (err) {
    ok = false;
    reason = err instanceof Error ? err.message : String(err);
  }
  return {
    runIndex,
    ok,
    reason,
    emitted,
    defects,
    durationMs: Date.now() - start,
  };
}

async function main(): Promise<void> {
  const allFlows = await flowsOfAxes();
  const FLOWS: Flow[] = ONLY.length ? allFlows.filter((f) => ONLY.includes(f.name)) : allFlows;
  const server = new ServerHandle();
  await server.start();
  console.log(`[shakeout] server up on ${BASE_URL}`);

  const flowResults: FlowResult[] = [];
  try {
    for (const flow of FLOWS) {
      console.log(`\n[shakeout] flow: ${flow.name} × ${RUNS_PER_FLOW}`);
      const runs: RunResult[] = [];
      for (let i = 0; i < RUNS_PER_FLOW; i++) {
        const r = await runOne(flow, server, i);
        const okMark = r.ok ? "ok" : "FAIL";
        const bugs = r.defects.length ? `; ${r.defects.length} defect(s)` : "";
        const errNote = r.reason ? `  err=${r.reason}` : "";
        console.log(
          `  · run ${i} … ${okMark} (${r.durationMs}ms, ${r.emitted.length} emits${bugs})${errNote}`,
        );
        runs.push(r);
      }
      flowResults.push({ flow: flow.name, declared: flow.declared, runs });
    }
  } finally {
    await server.stop();
  }

  const report = assembleFullReport(flowResults);
  const outDir = shakeoutOutDir();
  const reportPath = writeReport(report, outDir);
  printSummary(report);
  console.log(`\n[shakeout] report written to ${reportPath}`);

  process.exit(exitCodeFor(report));
}

main().catch((err) => {
  console.error("[shakeout] fatal", err);
  process.exit(2);
});
