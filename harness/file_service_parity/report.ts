// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the parity gate has found: each check as it is made, the hash of both answers for every
// route and case, the time each case took, and the verdict. This module alone writes its four
// variables.

import { createHash } from "node:crypto";

interface ParityRow {
  route: string;
  case: string;
  daemon: string;
  service: string;
}

interface Timing {
  group: string;
  name: string;
  ms: number;
}

const WHOLE_GROUP = "(group)";
const SLOWEST_SHOWN = 25;

let failures = 0;
let currentGroup = "setup";
const table: ParityRow[] = [];
const timings: Timing[] = [];

export function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

export const hash = (text: string | Buffer): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 12);

export function row(route: string, name: string, daemon: string, service: string): void {
  table.push({ route, case: name, daemon, service });
}

export function noteTime(name: string, began: number): void {
  const ms = performance.now() - began;
  timings.push({ group: currentGroup, name, ms });
  console.log(`TIME  ${currentGroup} | ${name} | ${ms.toFixed(0)} ms`);
}

export async function timed<T>(name: string, run: () => Promise<T> | T): Promise<T> {
  const began = performance.now();
  try {
    return await run();
  } finally {
    noteTime(name, began);
  }
}

export async function runGroup(name: string, run: () => Promise<void>): Promise<void> {
  currentGroup = name;
  await timed(WHOLE_GROUP, run);
}

function printParityTable(): void {
  console.log("\nparity table: route | case | daemon answer hash | service host answer hash");
  for (const { route, case: name, daemon, service } of table)
    console.log(
      `${daemon === service ? "equal  " : "DIFFER "} ${route} | ${name} | ${daemon} | ${service}`,
    );
}

function failRowsThatDiffer(): void {
  for (const { route, case: name, daemon, service } of table)
    if (daemon !== service) {
      failures += 1;
      console.log(`FAIL  hashes differ: ${route} ${name}`);
    }
}

function secondsOf(group: string): string {
  const own = timings.filter((timing) => timing.group === group && timing.name !== WHOLE_GROUP);
  const whole = timings.find((timing) => timing.group === group && timing.name === WHOLE_GROUP);
  const ms = whole?.ms ?? own.reduce((sum, timing) => sum + timing.ms, 0);
  return `${own.length} | ${(ms / 1000).toFixed(1)}`;
}

function printTimings(): void {
  console.log("\ntiming table: group | cases timed | total (s)");
  for (const group of new Set(timings.map((timing) => timing.group)))
    console.log(`  ${group} | ${secondsOf(group)}`);
  console.log(`slowest ${SLOWEST_SHOWN} cases: group | case | ms`);
  const slowest = timings
    .filter((timing) => timing.name !== WHOLE_GROUP)
    .sort((one, other) => other.ms - one.ms)
    .slice(0, SLOWEST_SHOWN);
  for (const { group, name, ms } of slowest) console.log(`  ${group} | ${name} | ${ms.toFixed(0)}`);
}

export function printVerdict(): number {
  printParityTable();
  failRowsThatDiffer();
  printTimings();
  console.log(
    failures === 0 ? "file_service_parity: ok" : `file_service_parity: ${failures} check(s) FAILED`,
  );
  return failures === 0 ? 0 : 1;
}
