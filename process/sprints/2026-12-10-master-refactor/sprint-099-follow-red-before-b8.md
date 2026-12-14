---
id: 99
card: building blocks B8, its failing test
status: closed
pass_kind: functional
---

# Sprint 99 — the test that following a record reads every run, red before B8

## scope

Write `substrate/tests/kernel/test_record_runs.py` with one test: a follower started before the first run of a record that receives two runs (the second started by resuming the record after its `RunFinalised`) receives every frame of both runs. Today `follow()` stops at the first `RunFinalised` (`kernel/log/live.py:109-119`), so the test fails. Mark it `@pytest.mark.xfail(strict=True, reason=...)` with the reason naming card building blocks B8, as `tests/kernel/test_run_finalised_is_terminal.py` does for ruling 6. Build the two-run record the way that file does. The test must fail by its own assertion (frames of the second run missing), not by an error; check that with `--runxfail`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-follow-red -b card/follow-red modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-follow-red`. `uv sync --extra dev` once. Commit and push the branch; do not merge. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run pytest tests/kernel/test_record_runs.py -q` reports 1 xfailed; `uv run pytest tests/kernel/test_record_runs.py -q --runxfail` fails on the assertion. Report both last lines.

## the rules

- Write no comments beyond the test's one-line docstring stating what it checks. Stop within an hour.

## signal report

The commit hash; each command's exit code and last line.

## close

Closed 2026-12-11. Commit `4bec6dc7`: `tests/kernel/test_record_runs.py`, one `xfail(strict=True)` test naming B8: a follower started before a two-run record misses the second run (seq 12 on) today. 1 xfailed; with `--runxfail` it fails on its assertion. Checks pass on the merged tree.
