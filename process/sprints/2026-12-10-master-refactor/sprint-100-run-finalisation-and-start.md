---
id: 100
card: building blocks B11, its rewrite half
status: closed
pass_kind: functional
---

# Sprint 100 — the run's finalisation and start return their decisions

## scope

The rewrite half of building blocks B11 (the plan's row is quoted in sprint 93; that card did the pure moves). The finalisation paths of `kernel/runtime.py` (today near lines 393-449 and 632-694) go to `run_finalisation.py`, whose functions return the decision and the payload for the Runtime to write; `_bootstrap` and `_resume_bootstrap` (near 452-535) go to `run_start.py`, which returns the restored sequence, counts and `run_id` for the Bus and the Runtime to write. The Runtime keeps the writes, so each piece of state has one writer. Behaviour does not change.

Specs that drive this code, all of which must pass unchanged: `uv run substrate conformance` checks 5, 9, 14 and 16; every test file that imports `substrate.kernel.runtime` directly (find with `git grep -lE "(from|import) substrate\.kernel\.runtime" tests/`); `tests/kernel/test_resume.py` and `tests/kernel/test_append_at_rest_k340.py`, whose xfails must stay xfailed. Read the diff in full before committing (master plan section 9 item 3).

Needs sprint 93 merged first.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, after sprint 93 has merged: `git worktree add ../card-run-finalisation -b card/run-finalisation modular-refactor`; work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-run-finalisation`; `uv sync --extra dev`. Push the branch; do not merge. Stage files by name. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

The specs above, and C3 and the ruff width check on the files this card writes.

## the home registry (master plan section 9 item 4)

Report a row for `runtime.py`, `run_finalisation.py` and `run_start.py`: path, the noun, the one decision it hides, the state it writes.

## the rules

- No behaviour changes. Moved code keeps comments that state what it does; write no new comments.
- Nothing is trimmed or wrapped to lower a count. Stop within an hour.

## signal report

Each commit's hash; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11. Commit `18f3e9b5`: `run_finalisation.py` returns what the terminal frames carry and `run_start.py` returns the opening frames and the restored run; the Runtime keeps every write, and frame order is unchanged. Conformance passes (checks 5, 9, 14, 16); 1,041 kernel, conformance, record, command-line and session tests pass (live-model tests excluded); `mypy --strict` and three import contracts pass. `runtime.py` falls from 899 to 560 lines, still over 500, so B11's row is not fully met; its baseline falls to 560, and the remaining split is for a later card.
