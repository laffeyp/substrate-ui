---
id: 36
card: substrate tests 2-F2
status: closed
pass_kind: functional
---

# Sprint 036 — One registry builder replaces five copies

## scope

Five session tests each build a session registry their own way. New `tests/support/registry_build.py` holds one deterministic factory and one turn helper that replace the copies in `tests/session/test_turn_failure_state_101.py` (about 41-69), `test_session_registry_consolidated_099.py` (about 40-78), `test_session_continued_347.py` (about 28-77), `test_turn_lock_timeout_356.py` (about 27-65), and the import in `test_session_turn_numbering.py` (about 20). Also delete `test_session_registry_consolidated_099.py` about 140-156, a copy of `test_session_registry_lazy_turn_index.py` about 15-40 (one test fewer). No test imports another test module.

This is card 2-F2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui), and ruling 6 and section 9 of the master plan beside it. Line numbers are from when the plan was written; read the files and find the code.

## files

`tests/support/registry_build.py`, `tests/session/test_turn_failure_state_101.py`, `tests/session/test_session_registry_consolidated_099.py`, `tests/session/test_session_continued_347.py`, `tests/session/test_turn_lock_timeout_356.py`, `tests/session/test_session_turn_numbering.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-f2 -b card/f2 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-f2`. Run `uv sync --extra dev` there once. Commit on `card/f2` and push it (`git push -u origin card/f2`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own test files: `uv run pytest tests/session/test_turn_failure_state_101.py tests/session/test_session_registry_consolidated_099.py tests/session/test_session_continued_347.py tests/session/test_turn_lock_timeout_356.py tests/session/test_session_turn_numbering.py -q`. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The five test files pass with their assertions unchanged; the collected count drops by exactly the one deleted duplicate; `grep -rnE '^\s*(from|import) (tests\.[a-z_.]+\.)?test_' tests/session` prints nothing for these files.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-10. Commit `e0d0561b`: `tests/support/registry_build.py` replaces five copies; one duplicate deleted (16 to 15 tests). The supervisor renamed `sid` and `reg` in `run_turn` to full words for the name check (`substrate` commit after the merge). Found, not in this card: `test_handoff_control_334.py` imports another test module.
