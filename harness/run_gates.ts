// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/run_gates.ts: runs a set of gates from the index, in index order, and reports.

import { spawnSync } from "node:child_process";
import { gateIndex, knownFailing, type GateEntry } from "./gate_index";

function argumentOf(flag: string): string | undefined {
  const at = process.argv.indexOf(flag);
  return at === -1 ? undefined : process.argv[at + 1];
}

function runEntry(entry: GateEntry): boolean {
  const env = { ...process.env, ...entry.env };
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
  let passed = 0;
  const held: string[] = [];
  for (const entry of entries) {
    const known = knownFailing.find((item) => item.gate === entry.name);
    console.log(`run_gates: ${entry.name}${known ? " (known failing)" : ""}`);
    const ok = runEntry(entry);
    if (known && ok) {
      console.error(`run_gates: ${entry.name} passes but is known failing; expiry ${known.expiry}`);
      return 1;
    }
    if (known) {
      held.push(entry.name);
    } else if (ok) {
      passed += 1;
    } else {
      console.error(`run_gates: ${entry.name} FAIL`);
      return 1;
    }
  }
  console.log(`run_gates: ${setName}: ${passed} ok, ${held.length} known failing`);
  return 0;
}

process.exit(runSet());
