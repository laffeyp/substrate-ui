---
id: 34
card: test harness 1 T19
status: closed
pass_kind: functional
---

# Sprint 034 — A gate keeps its launch folders when it passes

## scope

`harness/shakeout/editor_two_panes.ts` (about 114) calls `launch.cleanup({ keep: true })` in `finally`, so every run leaves its state folder. It keeps the folder only on failure, as the other gates do: `keep: code !== 0` or the file's equivalent.

This is card T19 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`harness/shakeout/editor_two_panes.ts`, in the substrate-ui repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-t19 -b card/t19 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-t19` only. Its Python runs through the sibling `../substrate`. Commit on `card/t19` and push it (`git push -u origin card/t19`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

The one gate: `npx tsx harness/shakeout/editor_two_panes.ts` (run `npm ci` and `npm run build` first in the new worktree). Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The gate passes, and a passing run leaves no new `electron-shakeout-*` folder in the temp directory (compare the folder list before and after).

## signal report

In your final message: each commit's hash, and each test command's exit code and pass count.

## close

Closed 2026-12-10. Commit `6bfeaac8`: `keep: code !== 0`. The gate passed; its state folder was removed.
