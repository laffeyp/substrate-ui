// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { invariantBreaks, type InvariantBreak } from "./trace_reading";

export interface BreakJudgement {
  gate: string;
  isExpected: (entry: InvariantBreak) => boolean;
  describe: (expected: InvariantBreak[]) => string;
  failure: number;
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
