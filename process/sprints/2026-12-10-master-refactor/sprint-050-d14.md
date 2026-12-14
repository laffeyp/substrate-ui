---
id: 50
card: test harness 2d D14
status: closed
pass_kind: functional
---

# Sprint 050 — A crash-recovery gate loads the live model roster for no reason

## scope

`harness/shakeout/renderer_crash_recovery.ts` launches with `roster: "live"` (about line 27) but sends no message; it waits for transcript rows (about 35-38) that binding alone draws. So a machine without network or the model command-line tools fails a crash-recovery gate on loading the roster. Use the default roster, unless reading the gate in full finds a step that needs the live one; in that case leave the roster and move the gate into the `live` set in `harness/gate_index.ts`, and say so.

This is card D14 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2d.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-d14 -b card/d14 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-d14`. Run `npm ci` there once; its Python runs through the sibling `../substrate`.

Commit on `card/d14` and push it (`git push -u origin card/d14`). Do not merge it. Do not remove the worktrees. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from your machine's temp or scratch folders.

## the tests to run

The one gate: `npx tsx harness/shakeout/renderer_crash_recovery.ts` (run `npm run build` first). Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The gate passes.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `63095dd8`: the gate uses the offline roster, since it sends no message. Reading it in full found it could not pass on any machine: a stale selector, a crash call that never crashed the renderer (it now calls `forcefullyCrashRenderer()` from main, as `fault_signals.ts` does), and a page handle that stays dead after reload. All three are fixed; the gate passed three times; its 15 suppressions are gone.
