---
id: 94
card: building blocks B13
status: pending
pass_kind: functional
---

# Sprint 94 — building blocks B13

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B13. `conformance/conformance.py` into three; `conformance_perf.py` renamed.** Move. Gate: `substrate conformance` prints the same seventeen lines with the same statuses.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-conformance-split -b card/conformance-split modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-conformance-split`. Run `uv sync --extra dev` there once. Commit on `card/conformance-split` and push it (`git push -u origin card/conformance-split`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run substrate conformance` before and after; the seventeen lines and their statuses are identical. Nothing else.





## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.
