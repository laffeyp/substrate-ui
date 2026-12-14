---
id: 29
card: substrate tests 2-D8
status: closed
pass_kind: functional
---

# Sprint 029 — An application test that accepts a kind nothing emits

## scope

`tests/topologies/test_bundled_app_factories_224b.py` (about 59) accepts `MaxRoundsExhausted`; `best_of_n` emits `Exhausted` (see `tests/topologies/best_of_n/test_best_of_n.py` about 25). Assert `Solved` or `Exhausted`.

This is card 2-D8 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/topologies/test_bundled_app_factories_224b.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-d8 -b card/d8 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-d8` only. Run `uv sync --extra dev` there once before testing. Commit on `card/d8` and push it (`git push -u origin card/d8`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/topologies/test_bundled_app_factories_224b.py -q`. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file passes and names no `MaxRoundsExhausted`.

## signal report

In your final message: each commit's hash, and each test command's exit code and pass count.

## close

Closed 2026-12-10. Commit `0cd49df2`: asserts `Solved` or `Exhausted`; the test renamed to match. 10 passed.
