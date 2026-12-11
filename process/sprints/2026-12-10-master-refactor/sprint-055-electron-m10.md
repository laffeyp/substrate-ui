---
id: 55
card: electron-main M10
status: closed
pass_kind: functional
---

# Sprint 055 — The invariant checker by rule

## scope

Do exactly what card M10 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-electron-main.md` says (its rows 16 to 20 for the target): `PaneState` splits into the T4 fields and the rest; `waits` and the counters move to their rows; `see` becomes a dispatch that calls each family in today's order with the early return kept; the suppression at about line 198 goes. `harness/shakeout/connection_baselines.ts` (now `harness/measurements/connection_baselines.ts`), the two specs and the `electron/invariants.ts` entry of `harness/library/product_imports.json` change in the same commit.

Line numbers in the plan are from when it was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-electron-m10 -b card/electron-m10 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-electron-m10`. Run `npm ci` there once; its Python runs through the sibling `../substrate`. Commit on `card/electron-m10` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The card's own grades: `electron/main/__tests__/invariants.spec.ts` unchanged except its path, and green; the gate `invariant_signals` passes. Then `npx tsx scripts/smallest_test_set.ts --base modular-refactor`: run its specs (`npx tsx --test <files>`) and pytest files; run its gates only if it lists 3 or fewer, otherwise report the list. A gate whose only change is a renamed identifier the typecheck covers need not run; say which. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`npm run build`, `npm run lint`, `npm run cycles`, `check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py` exit 0; the grades above pass; moves show as renames in `git diff -M --stat modular-refactor`.

## signal report

In your final message: each commit's hash, each command's exit code and count, and the picker's list.

## close

Closed 2026-12-11, merged as `36fdaf51`. Commit `27db4092`: the checker is six files under `electron/main/invariants/`, `see` a dispatch in today's order; the spec moved to `electron/main/__tests__/` (19 pass); `invariant_signals` passes; the old and new checker gave the same breaks on 135,544 random records. The old file's rule-by-rule header comment did not carry over.
