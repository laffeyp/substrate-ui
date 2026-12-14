---
id: 26
card: substrate tests 2-D10
status: closed
pass_kind: functional
---

# Sprint 026 — A CLI test that names /tmp

## scope

`tests/topologies/test_bundled_topologies.py` (about 25) passes `--root /tmp/x_nonesuch`. It uses a path under `tmp_path`.

This is card 2-D10 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/topologies/test_bundled_topologies.py`, in the substrate repository. No other file, except a product module a check in this card shows to be wrong (card D1 only).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-st-d10 -b card/st-d10 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-st-d10` only. Commit on `card/st-d10` and push it (`git push -u origin card/st-d10`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/topologies/test_bundled_topologies.py -q`. Run nothing else: no other test file, no whole-suite run, no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file passes, and it names no `/tmp` path.

## signal report

In your final message: each commit's hash, and the test command's exit code and pass count at each commit.

## close

Closed 2026-12-10, merged into substrate `modular-refactor` as `c9e4bbea`. Commit `c84d262a`: `--root` under `tmp_path`. 40 passed, 1 skipped.

All nine merged files run together: 180 passed, 1 skipped, in 29 seconds.
