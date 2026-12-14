---
id: 30
card: substrate tests 2-D12
status: closed
pass_kind: functional
---

# Sprint 030 — A walk of the real filesystem

## scope

`tests/topologies/tool_loop/test_walking_tools_bounded_107.py` (about 22) globs `**/*` from `/`, so its time and result depend on the machine. Build a tree of more than `_MAX_GLOB_HITS` files under `tmp_path` and glob that.

This is card 2-D12 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/topologies/tool_loop/test_walking_tools_bounded_107.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-d12 -b card/d12 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-d12` only. Run `uv sync --extra dev` there once before testing. Commit on `card/d12` and push it (`git push -u origin card/d12`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/topologies/tool_loop/test_walking_tools_bounded_107.py -q`. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file passes, and it globs nothing outside `tmp_path`.

## signal report

In your final message: each commit's hash, and each test command's exit code and pass count.

## close

Closed 2026-12-10. Commit `95af286e`: a 400-file tree under `tmp_path` against a cap of 200; the wall-clock assertion went with the root walk. 3 passed in 0.6s.
