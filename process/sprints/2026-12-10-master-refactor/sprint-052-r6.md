---
id: 52
card: substrate tests 1-R6
status: closed
pass_kind: functional
---

# Sprint 052 — Two test files over 500 lines

## scope

`tests/assay/test_assay_report.py` and `tests/kernel/test_robustness.py` are over 500 lines at 100 columns. Split each into files under 500 by subject, as the plan's section 2 rows say (three files each); `test_robustness.py` keeps using `tests/kernel/robustness_topologies.py`. Pure moves: no test changes, none added or lost.

This is card 1-R6 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## where to work

The size and name checks live in substrate-ui and read `../substrate`, so work in a pair of worktrees:

- `mkdir -p "/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r6"`
- from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-r6/substrate -b card/r6 modular-refactor`
- from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add --detach ../card-r6/substrate-ui modular-refactor`

Edit only `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r6/substrate`; run `uv sync --extra dev` there once. From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r6/substrate-ui`, `python3 scripts/check_file_size.py`, `check_names.py` and `check_private_imports.py` must exit 0 before you push.

Commit on `card/r6` and push it (`git push -u origin card/r6`). Do not merge it. Do not remove the worktrees. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from your machine's temp or scratch folders.

## the tests to run

`uv run pytest tests/assay/test_assay_report.py tests/kernel/test_robustness.py -q` before (the count), and the new files after. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

Every new file is under 500 lines at 100 columns; the collected count over the new files equals the old count; every test passes.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `92c73dec`: six files of 107 to 285 lines; 45 passed before and after. The builder's baseline entry, `scripts/baselines/entries/substrate-tests-1-R6.json`, was committed in substrate-ui by the supervisor.
