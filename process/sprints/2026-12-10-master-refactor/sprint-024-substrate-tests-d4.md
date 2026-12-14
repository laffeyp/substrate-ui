---
id: 24
card: substrate tests 2-D4
status: closed
pass_kind: functional
---

# Sprint 024 — The sandbox write check with a pass body

## scope

`tests/topologies/tool_loop/test_realmodel_tool_exec.py` (about 149-156) loops over results and does nothing. Assert that no bash result with exit code 0 and empty stderr ran the escape command.

This is card 2-D4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/topologies/tool_loop/test_realmodel_tool_exec.py`, in the substrate repository. No other file, except a product module a check in this card shows to be wrong (card D1 only).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-st-d4 -b card/st-d4 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-st-d4` only. Commit on `card/st-d4` and push it (`git push -u origin card/st-d4`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/topologies/tool_loop/test_realmodel_tool_exec.py -q`. Run nothing else: no other test file, no whole-suite run, no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file passes or skips as before (it may need a real model); the loop body asserts.

## signal report

In your final message: each commit's hash, and the test command's exit code and pass count at each commit.

## close

Closed 2026-12-10, merged into substrate `modular-refactor` as `69b79253`. Commit `ba6cfb2d`: each escape call is paired with its result and asserted. 2 passed with the real model.
