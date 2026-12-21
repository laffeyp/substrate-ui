// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/run_gates.ts: runs every gate of a set from the index, in index order, and lists each
// that failed at the end.

import { spawnSync } from "node:child_process";
import { gateIndex, knownFailing } from "./gate_index";
import type { GateEntry } from "./gate_index/gate_entry";
import { testAppEnvironment } from "./library/app_environment";

function argumentOf(flag: string): string | undefined {
  const at = process.argv.indexOf(flag);
  return at === -1 ? undefined : process.argv[at + 1];
}

function runEntry(entry: GateEntry): boolean {
  const env = { ...testAppEnvironment(process.env), ...entry.env };
  const command = ["tsx", entry.path, ...(entry.args ?? [])];
  const done = spawnSync("npx", command, { env, stdio: "inherit" });
  return done.status === 0;
}

function selectEntries(): { label: string; entries: GateEntry[] } | undefined {
  const names = argumentOf("--names");
  if (names !== undefined) {
    const wanted = names.split(",").filter((name) => name !== "");
    return { label: "names", entries: gateIndex.filter((entry) => wanted.includes(entry.name)) };
  }
  const setName = argumentOf("--set");
  if (!setName) {
    return undefined;
  }
  return { label: setName, entries: gateIndex.filter((entry) => entry.sets.includes(setName)) };
}

function runEntries(setName: string, entries: GateEntry[]): number {
  let passed = 0;
  const held: string[] = [];
  const skipped: string[] = [];
  const failed: string[] = [];
  for (const entry of entries) {
    if (entry.desktop && process.env.SUBSTRATE_TEST_DESKTOP !== "1") {
      skipped.push(entry.name);
      console.log(`run_gates: SKIP ${entry.name}: requires SUBSTRATE_TEST_DESKTOP=1`);
      continue;
    }
    const known = knownFailing.find((item) => item.gate === entry.name);
    console.log(`run_gates: ${entry.name}${known ? " (known failing)" : ""}`);
    const ok = runEntry(entry);
    if (known && ok) {
      failed.push(`${entry.name} passes but is known failing; expiry ${known.expiry}`);
    } else if (known) {
      held.push(entry.name);
    } else if (ok) {
      passed += 1;
    } else {
      failed.push(entry.name);
    }
  }
  failed.forEach((line) => console.error(`run_gates: FAIL ${line}`));
  console.log(
    `run_gates: ${setName}: ${passed} ok, ${failed.length} failed, ${held.length} known failing, ${skipped.length} desktop skipped`,
  );
  return failed.length === 0 ? 0 : 1;
}

function runSet(): number {
  const picked = selectEntries();
  if (!picked) {
    console.error("usage: npx tsx harness/run_gates.ts (--set <set> | --names a,b,c) [--list]");
    return 2;
  }
  const { label: setName, entries } = picked;
  if (entries.length === 0) {
    console.error(`run_gates: no entries in the set "${setName}"`);
    return 2;
  }
  if (process.argv.includes("--list")) {
    entries.forEach((entry) => console.log(entry.path));
    return 0;
  }
  return runEntries(setName, entries);
}

process.exit(runSet());
