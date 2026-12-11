---
id: 51
card: substrate tests 1-R1
status: closed
pass_kind: functional
---

# Sprint 051 — Kernel tests off sessions

## scope

Two kernel test files also test sessions: `tests/kernel/test_append_at_rest_k340.py` and `tests/kernel/test_cancel_before_start_354.py`. Split each as the plan's section 2 rows say: the kernel half stays in `tests/kernel/` and drops `DeterministicResponder`, `session_topology`, `SessionRegistry` and `session_config`; the session half goes to a new file under `tests/session/`, named for what it tests, and runs unchanged. The kernel halves keep their eleven assertions unchanged. No test is added or lost. (A later card moves the session halves to substrate-ui.)

This is card 1-R1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## where to work

The size and name checks live in substrate-ui and read `../substrate`, so work in a pair of worktrees:

- `mkdir -p "/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r1"`
- from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-r1/substrate -b card/r1 modular-refactor`
- from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add --detach ../card-r1/substrate-ui modular-refactor`

Edit only `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r1/substrate`; run `uv sync --extra dev` there once. From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r1/substrate-ui`, `python3 scripts/check_file_size.py`, `check_names.py` and `check_private_imports.py` must exit 0 before you push.

Commit on `card/r1` and push it (`git push -u origin card/r1`). Do not merge it. Do not remove the worktrees. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from your machine's temp or scratch folders.

## the tests to run

`uv run pytest` over the two old files before (the count), and over the old and new files after. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The kernel halves import nothing from `substrate.session` or the responders; every test passes; the collected count over the old and new files equals the old count.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `1502dd31`: kernel halves `test_append_at_rest.py` and `test_cancel_before_start.py` import no session code; the session halves are `tests/session/test_append_event.py` and `test_interrupt_during_bootstrap.py`; 10 passed before and after. The builder had copied the `cancel_on_creation` fault into both halves; the supervisor moved its body to `tests/support/runtime_faults.py` (one copy).
