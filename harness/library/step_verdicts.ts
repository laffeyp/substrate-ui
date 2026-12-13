// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { invariantBreaks, type InvariantBreak } from "./trace_reading";

export interface StepVerdict {
  name: string;
  bound: number;
  ms: number;
  ok: boolean;
  why?: string;
  pending?: string[];
}

export interface BreakJudgement {
  gate: string;
  isExpected: (entry: InvariantBreak) => boolean;
  describe: (expected: InvariantBreak[]) => string;
  failure: number;
}

const MAX_LISTED = 20;

export function printVerdicts(gate: string, verdicts: StepVerdict[]): void {
  console.log(`${gate}: step | bound ms | took ms | verdict`);
  for (const verdict of verdicts) {
    const result = verdict.ok ? "ok" : `MISSED: ${String(verdict.why)}`;
    console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${result}`);
  }
}

export function byRoute(lines: string[]): string {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const route = line
      .replace(/^HELD /, "")
      .split(" (")[0]
      .replace(/\/(session|records)\/[^/?]+/, "/$1/<id>")
      .replace(/\?.*$/, "");
    counts.set(route, (counts.get(route) ?? 0) + 1);
  }
  return Array.from(counts)
    .sort((first, second) => second[1] - first[1])
    .map(([route, count]) => `${count} x ${route}`)
    .join(", ");
}

export function printFailure(
  gate: string,
  kind: string,
  context: string,
  pending: string[],
  missed: StepVerdict[],
): void {
  const heading = `${gate}: FAIL (${kind}) — ${missed.length} step(s) missed with ${context}`;
  console.error(`${heading}; ${pending.length} request(s) still pending`);
  if (pending.length) console.error(`  pending at the end by route: ${byRoute(pending)}`);
  for (const line of pending.slice(0, MAX_LISTED)) console.error(`  pending: ${line}`);
  if (pending.length > MAX_LISTED) {
    console.error(`  ... and ${pending.length - MAX_LISTED} more pending`);
  }
  for (const verdict of missed) {
    const waiting = verdict.pending?.length
      ? `; ${verdict.pending.length} waiting then (${byRoute(verdict.pending)})`
      : "";
    console.error(
      `  missed: ${verdict.name} (bound ${verdict.bound} ms): ${String(verdict.why)}${waiting}`,
    );
  }
}

export function judgeBreaks(state: string, code: number, judgement: BreakJudgement): number {
  const broken = invariantBreaks(state);
  const expected = broken.filter(judgement.isExpected);
  const other = broken.filter((entry) => !expected.includes(entry));
  const named = other.map((entry) => `${entry.rule} pane ${String(entry.pane)}`).join(", ");
  const otherText = `${other.length} other${other.length ? `: ${named}` : ""}`;
  const heading = `${judgement.gate}: INVARIANT_BROKEN in main.jsonl`;
  console.log(`${heading}: ${judgement.describe(expected)}; ${otherText}`);
  return other.length > 0 && code === 0 ? judgement.failure : code;
}

/** A check and what to say when it fails; `failed` keeps the messages of those that did. */
export type Finding = [boolean, string];
export const failed = (findings: Finding[]): string[] =>
  findings.filter(([ok]) => !ok).map(([, message]) => message);

/** One step's verdict: what failed, and one line of what held. */
export interface Step {
  problems: string[];
  seen: string;
}

export const READ_BOUND = 5_000;
export const POLL_MS = 50;
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface Verdict {
  name: string;
  bound: number;
  ms: number;
  ok: boolean;
  why: string;
  streams: string;
  pending?: string[];
}

export class Steps {
  readonly verdicts: Verdict[] = [];
  /** `probe`: a line recorded at the start of each step (a gate that reports the streams open
   *  then). `onMiss`: the requests waiting when a step misses, read then, since a later step may
   *  leave the pane and end them. */
  constructor(
    private readonly probe: () => string = () => "",
    private readonly onMiss: () => string[] = () => [],
  ) {}

  /** One named step with a bound. Returns whether it held; a miss is recorded, never thrown, so the
   *  steps that do not depend on it still run and the report holds every miss. */
  async step(name: string, bound: number, fn: () => Promise<void>): Promise<boolean> {
    const started = Date.now();
    const streams = this.probe();
    try {
      await fn();
      this.verdicts.push({ name, bound, ms: Date.now() - started, ok: true, why: "", streams });
      return true;
    } catch (err) {
      this.verdicts.push({
        name,
        bound,
        ms: Date.now() - started,
        ok: false,
        why: (err as Error).message.split("\n")[0],
        streams,
        pending: this.onMiss(),
      });
      return false;
    }
  }
}

/** Polls `read` every 50 ms until `ok` holds or `bound` ms pass; throws naming what was last read.
 */
export async function pollUntil<T>(
  what: string,
  bound: number,
  read: () => Promise<T>,
  ok: (value: T) => boolean,
): Promise<T> {
  const deadline = Date.now() + bound;
  let value = await read();
  while (!ok(value)) {
    if (Date.now() >= deadline)
      throw new Error(`${what}; last read ${JSON.stringify(value)?.slice(0, 160)}`);
    await sleep(POLL_MS);
    value = await read();
  }
  return value;
}
