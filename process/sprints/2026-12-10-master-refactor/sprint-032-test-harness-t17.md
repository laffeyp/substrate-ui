---
id: 32
card: test harness 1 T17
status: closed
pass_kind: functional
---

# Sprint 032 — The design frames tool reads a sheet from outside the repository

## scope

`scripts/render_design_frames.ts` reads `../design/received/handoff 5/sheets/...` (about line 17); that folder does not exist in the repository. It takes the sheet path from its first argument or `DESIGN_SHEET`, and without one exits 1 with a usage line naming what it needs.

This is card T17 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`scripts/render_design_frames.ts`, in the substrate-ui repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-t17 -b card/t17 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-t17` only. Its Python runs through the sibling `../substrate`. Commit on `card/t17` and push it (`git push -u origin card/t17`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Nothing else: the tool has no test file and drives no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`npx tsx scripts/render_design_frames.ts` with no argument exits 1 and prints the usage line; `npm run lint` passes on the file.

## signal report

In your final message: each commit's hash, and each test command's exit code and pass count.

## close

Closed 2026-12-10. Commit `f4206dfa`: the sheet comes from the first argument or `DESIGN_SHEET`; without one the tool exits 1 with a usage line. The supervisor corrected the header's usage example (`a8547d9c`).
