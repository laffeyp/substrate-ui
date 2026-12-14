---
id: 44
card: substrate tests 1-R4
status: closed
pass_kind: functional
---

# Sprint 044 — Command-line tests off the examples

## scope

Ruling 8 takes the example topologies out of the package, so substrate's command-line tests must not run them. `tests/cli/test_cli_failure_surfacing.py` (about 65-70, 96-101, 119-126) runs the example `code_review` by name; each of those tests registers a small topology of its own instead and drives it through the same command. `tests/cli/test_main_module.py` (about 15-23) runs `demo replay code_review`; it writes a record of its own topology and replays that with the `replay` verb. The tests keep their exit codes and output strings. The frame pin in `test_cli_failure_surfacing.py` already uses `substrate.testing.pin_frames`.

This is card 1-R4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## files

`tests/cli/test_cli_failure_surfacing.py`, `tests/cli/test_main_module.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-r4 -b card/r4 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r4`. Run `uv sync --extra dev` there once. Commit on `card/r4` and push it (`git push -u origin card/r4`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run pytest tests/cli/test_cli_failure_surfacing.py tests/cli/test_main_module.py -q`. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

Both files pass with the same exit codes and output strings asserted as before; `grep -n code_review tests/cli/test_cli_failure_surfacing.py tests/cli/test_main_module.py` prints nothing.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `4d2886c8`: the CLI tests run a topology of their own and replay a record they write; 10 passed; no `code_review` left. `test_main_module` now asserts the `replay` verb's own line, because `demo replay` and its output go with ruling 8. The tests still name their topology with `register_topology` and `--topology`; ruling 8's card B17 moves them to `--topology-module`.
