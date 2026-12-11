---
id: 27
card: substrate tests 2-D5
status: closed
pass_kind: functional
---

# Sprint 027 — A test that reads source text

## scope

`tests/session/test_session_shapes_both_read_260.py` (about 92-95) counts the text `turn_replies(` in `delegate.py`. Delete that one test; the delegation tests guard the behaviour. Leave the file's other tests.

This is card 2-D5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/session/test_session_shapes_both_read_260.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-d5 -b card/d5 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-d5` only. Run `uv sync --extra dev` there once before testing. Commit on `card/d5` and push it (`git push -u origin card/d5`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/session/test_session_shapes_both_read_260.py -q`. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file's remaining tests pass; the collected count of the file drops by exactly one.

## signal report

In your final message: each commit's hash, and each test command's exit code and pass count.

## close

Closed 2026-12-10. Commit `11382814`: the source-counting test deleted; the file collects 4 tests, one fewer, all pass.
