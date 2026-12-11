---
id: 35
card: substrate tests 1-X5
status: closed
pass_kind: functional
---

# Sprint 035 — Two tests that pin what ruling 6 reverses, landed as expected failures

## scope

Master plan ruling 6 says a record is a sequence of runs: an `ExternalEvent` on a record whose last run is finalised starts a new run on the same record. Today's code does not do that yet; building blocks B9 and orchestration O-18 will. This card writes the failing tests first, each marked `pytest.mark.xfail(strict=True, reason="ruling 6; fixed by B9")` (the session test: `reason="ruling 6; fixed by O-18"`), so CI passes now and the fix that forgets to remove the marker fails.

1. New `tests/kernel/test_run_finalised_is_terminal.py`: each `RunFinalised` closes a distinct run id; no frame of a run follows its `RunFinalised`; an append to a finalised record writes a new `RunStarted` first. Use the kernel's public names and the patterns of `tests/kernel/test_append_at_rest_k340.py`.
2. In `tests/session/test_delegate_reaches_an_ended_or_vanished_session.py` (about 71-94 checks only that the status leaves `ended`): add a test that a turn delivered to an ended session lands in a new run of the same record (a `RunStarted` after the earlier `RunFinalised`).

Do not touch `tests/kernel/test_append_at_rest_k340.py`; its old pin is deleted in B9's commit.

This is card 1-X5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui), and ruling 6 and section 9 of the master plan beside it. Line numbers are from when the plan was written; read the files and find the code.

## files

`tests/kernel/test_run_finalised_is_terminal.py`, `tests/session/test_delegate_reaches_an_ended_or_vanished_session.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-x5 -b card/x5 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-x5`. Run `uv sync --extra dev` there once. Commit on `card/x5` and push it (`git push -u origin card/x5`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own test files: `uv run pytest tests/kernel/test_run_finalised_is_terminal.py tests/session/test_delegate_reaches_an_ended_or_vanished_session.py -q`. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

Both files run with every new test reported as `xfailed` (not `xpassed`, not failed) and every old test passing.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-10. Commit `7df3b732`: three kernel tests and one session test, each `xfail(strict=True)` and each failing for the reason it pins (checked with `--runxfail`). 4 passed, 4 xfailed. The kernel file imports `pause_resume_topology` from `tests.kernel.test_resume`, as `test_append_at_rest_k340.py` does; card 1-P4 moves that topology to `tests/support/`.
