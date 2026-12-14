---
id: 37
card: substrate tests 1-R7
status: closed
pass_kind: functional
---

# Sprint 037 — The coding references as data

## scope

`tests/assay/test_coding_problems.py` holds `_REFERENCES` (about 18-173): 65 lines over 100 columns of string literals no formatter wraps. Move them to `tests/assay/coding_references.toml` beside the test, read with `tomllib`; the test keeps its cases. (A later card moves the test and its data to `research/` together.)

This is card 1-R7 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui), and ruling 6 and section 9 of the master plan beside it. Line numbers are from when the plan was written; read the files and find the code.

## files

`tests/assay/test_coding_problems.py`, `tests/assay/coding_references.toml`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-r7 -b card/r7 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r7`. Run `uv sync --extra dev` there once. Commit on `card/r7` and push it (`git push -u origin card/r7`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own test files: `uv run pytest tests/assay/test_coding_problems.py -q`. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`test_bank_is_nontrivial_and_each_problem_has_a_reference` passes and the 58 `test_reference_passes_both_gates` cases pass, the same count as before; no line in the test file is over 100 columns.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-10. Commit `3d852a6e`: the references in `tests/assay/coding_references.toml`. 73 passed in 217s: the bank has 71 problems, not the plan's 58.
