// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/library/gate_runner.ts: one gate's run, its pass line and its exit code.

export async function runGate(name: string, body: () => Promise<void>): Promise<void> {
  try {
    await body();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`${name} FAIL: ${message}`);
    process.exit(1);
  }
  console.log(`${name} ok`);
  process.exit(0);
}
