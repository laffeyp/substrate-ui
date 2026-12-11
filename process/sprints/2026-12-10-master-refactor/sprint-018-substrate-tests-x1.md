---
id: 18
card: substrate tests 1-X1
status: closed
pass_kind: functional
---

# Sprint 018 — Source scans that depend on test order

## scope

`tests/assay/test_harness_events.py` (about line 74) and `tests/assay/test_container_events.py` (about 118-119) read `sys.modules[...]` without importing the module, so run alone (`pytest -k test_harness_source_contains_five_event_kinds`) the first raises `KeyError`. Each test imports the module it reads.

This is card 1-X1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/assay/test_harness_events.py`, `tests/assay/test_container_events.py`, in the substrate repository. No other file, except a product module a check in this card shows to be wrong (card D1 only).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-st-x1 -b card/st-x1 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-st-x1` only. Commit on `card/st-x1` and push it (`git push -u origin card/st-x1`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/assay/test_harness_events.py tests/assay/test_container_events.py -q`. Run nothing else: no other test file, no whole-suite run, no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

Each test passes when run alone with `-k`, and each file passes.

## signal report

In your final message: each commit's hash, and the test command's exit code and pass count at each commit.

## close

Closed 2026-12-10, merged into substrate `modular-refactor` as `6d4e1032`. Commit `a3836131`: both tests import the module they scan; 6 passed, and each passes alone with `-k`.
