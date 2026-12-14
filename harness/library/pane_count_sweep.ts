// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { spawnSync } from "node:child_process";

export interface SweepGate {
  name: string;
  script: string;
  childVariable: string;
  sweepVariable: string;
  timeoutMinutes: number;
}

function runAt(gate: SweepGate, panes: number): { code: number; tail: string } {
  const child = spawnSync("npx", ["tsx", gate.script], {
    env: {
      ...process.env,
      PANES: String(panes),
      [gate.childVariable]: "1",
      [gate.sweepVariable]: "",
    },
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    timeout: gate.timeoutMinutes * 60_000,
  });
  const verdict = new RegExp(`${gate.name}: (ok|FAIL)`);
  const lines = `${child.stdout}${child.stderr}`.split("\n").filter((line) => verdict.test(line));
  return { code: child.status ?? 2, tail: lines[lines.length - 1] ?? "no verdict line" };
}

export function smallestFailing(gate: SweepGate, from: number, to: number): number | null {
  for (let panes = from; panes <= to; panes++) {
    const result = runAt(gate, panes);
    console.log(`${gate.name}: sweep — PANES=${panes}: exit ${result.code}; ${result.tail}`);
    if (result.code !== 0) return panes;
  }
  return null;
}
