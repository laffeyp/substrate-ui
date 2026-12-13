// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

export interface Hunk {
  old_start: number;
  old_count: number;
  new_start: number;
  new_count: number;
  lines: string[];
}

export const lines = (s: string) => (s === "" ? 0 : s.replace(/\n$/, "").split("\n").length);
/** Sprint 462: a count of lines in words, "1 line" or "N lines". */
export const linesText = (n: number): string => `${n} line${n === 1 ? "" : "s"}`;

type Op = "keep" | "del" | "ins";
/** The line diff of two texts by longest common subsequence, as a list of keep / del / ins steps.
 *  The lines the texts share at the head and the tail are kept without the table (sprint 424: the
 *  status line diffs the buffer on each pause in typing, where only the middle differs). */
export function diffOps(prev: string, next: string): Op[] {
  const all = (t: string) => (t === "" ? [] : t.replace(/\n$/, "").split("\n"));
  const fa = all(prev),
    fb = all(next);
  let head = 0;
  while (head < fa.length && head < fb.length && fa[head] === fb[head]) head++;
  let tail = 0;
  while (
    tail < fa.length - head &&
    tail < fb.length - head &&
    fa[fa.length - 1 - tail] === fb[fb.length - 1 - tail]
  )
    tail++;
  const a = fa.slice(head, fa.length - tail),
    b = fb.slice(head, fb.length - tail);
  const n = a.length,
    m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: Op[] = [];
  let i = 0,
    j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      ops.push("keep");
      i++;
      j++;
    } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      ops.push("ins");
      j++;
    } else {
      ops.push("del");
      i++;
    }
  }
  return [...new Array<Op>(head).fill("keep"), ...ops, ...new Array<Op>(tail).fill("keep")];
}

/** The lines `next` has that `prev` does not, and the reverse. */
export function lineDelta(prev: string, next: string): { plus: number; minus: number } {
  const ops = diffOps(prev, next);
  return {
    plus: ops.filter((op) => op === "ins").length,
    minus: ops.filter((op) => op === "del").length,
  };
}

/** The changes from `prev` to `next` as git writes them with -U0: each run of removed and added
 *  lines, its removed lines first; a count of 0 starts at the line before (sprint 424: the centre
 *  marks the buffer). */
export function lineHunks(prev: string, next: string): Hunk[] {
  const all = (t: string) => (t === "" ? [] : t.replace(/\n$/, "").split("\n"));
  const a = all(prev),
    b = all(next);
  const out: Hunk[] = [];
  let i = 0,
    j = 0,
    run: { i: number; j: number; minus: string[]; plus: string[] } | null = null;
  const close = () => {
    if (!run) return;
    const oc = run.minus.length,
      nc = run.plus.length;
    out.push({
      old_start: oc ? run.i + 1 : run.i,
      old_count: oc,
      new_start: nc ? run.j + 1 : run.j,
      new_count: nc,
      lines: [...run.minus.map((l) => "-" + l), ...run.plus.map((l) => "+" + l)],
    });
    run = null;
  };
  for (const op of diffOps(prev, next)) {
    if (op === "keep") {
      close();
      i++;
      j++;
      continue;
    }
    run ??= { i, j, minus: [], plus: [] };
    if (op === "del") {
      run.minus.push(a[i]);
      i++;
    } else {
      run.plus.push(b[j]);
      j++;
    }
  }
  close();
  return out;
}
