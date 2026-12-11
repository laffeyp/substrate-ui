---
id: 49
card: test harness 2f F15
status: closed
pass_kind: functional
---

# Sprint 049 — Comments state what the code does

## scope

Three files carry comments that tell history instead of what the code does: `vite.config.ts` (about 6-15), `harness/vm_smoke.ts` (about 70-71), `harness/shakeout/transcript_follow.ts` (about 14-15, 40-43). Each becomes a plain statement of what the code does now, or goes. Change comments only; no code line changes.

This is card F15 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2f.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-f15 -b card/f15 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-f15`. Run `npm ci` there once; its Python runs through the sibling `../substrate`.

Commit on `card/f15` and push it (`git push -u origin card/f15`). Do not merge it. Do not remove the worktrees. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from your machine's temp or scratch folders.

## the tests to run

None: only comments change, so no test runs.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`python3 scripts/check_code_unchanged.py` passes the commit (it confirms only comments changed); `npm run lint` and `npm run build` exit 0.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `7082fa12`: the three files' history comments are now statements of what the code does; `check_code_unchanged.py` confirms no code changed; one suppression count pruned.
