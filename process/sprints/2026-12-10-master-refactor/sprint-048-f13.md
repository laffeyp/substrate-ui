---
id: 48
card: test harness 2f F13
status: closed
pass_kind: functional
---

# Sprint 048 — The icon tool reads its source from outside the repository

## scope

`scripts/make_icon.py` (about line 26) reads `../substrate-art/MASCOT-canonical-oref.png`. The output is committed, so builds do not break, but the tool fails without that sibling folder. It takes the source path from its first argument and, without one, exits 1 with a usage line naming what it needs, as `scripts/render_design_frames.ts` now does.

This is card F13 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2f.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-f13 -b card/f13 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-f13`. Run `npm ci` there once; its Python runs through the sibling `../substrate`.

Commit on `card/f13` and push it (`git push -u origin card/f13`). Do not merge it. Do not remove the worktrees. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from your machine's temp or scratch folders.

## the tests to run

None beyond the artifact contract.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`python3 scripts/make_icon.py` with no argument exits 1 and prints the usage line; `ruff check scripts/make_icon.py` passes.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `4e3554e7`: the mascot PNG is the first argument; without it the tool exits 1 with a usage line.
