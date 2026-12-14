---
id: 43
card: substrate tests 1-P4
status: closed
pass_kind: functional
---

# Sprint 043 — Shared test data out of test modules

## scope

Tests import data and helpers from other test modules, which the plan's check 3 forbids: a test module is a test, not a library. `grep -rnE "^\s*(from|import) (tests\.[a-z_.]+\.)?test_[a-z0-9_]+" tests` prints nine lines today. Move each shared piece into `tests/support/` (or beside its tests where the plan says so), and point every importer at the new module. Moves only: no behaviour change, no test added or removed.

- `tests/support/pause_resume.py`: the pause-resume topology and its event kinds from `tests/kernel/test_resume.py` (about 36-106: `pause_resume_topology`, `ApprovalGranted`, `Stage1Done` and what they need). Importers: `test_resume.py`, `test_append_at_rest_k340.py`, `test_run_finalised_is_terminal.py`.
- `tests/support/session_turns.py`: `Capture`, `_events`, `_turn`, `_whole` from `tests/session/test_changes_reach_next_prompt_300.py` (about 36-87), as public names. Importers: that file and `test_handoff_control_334.py`.
- `tests/support/code_evolution_task.py`: `_GENOME` and `_TASK` from `tests/topologies/test_code_evolution_declared_383.py`, as public names. Importers: that file and `tests/kernel/test_join_rest_of_fanin_450.py`.
- `tests/support/best_of_n_parts.py`: `_draft_factory`, `_topology`, `_validate_factory` from `tests/topologies/best_of_n/test_best_of_n.py`, as public names. Importers: that file and `tests/kernel/test_joins_449.py`.
- `tests/kernel/robustness_topologies.py`: the topologies `tests/kernel/test_robustness.py` declares for its tests.
- `tests/assay/case_results.py`: the case-result builders of `tests/assay/test_assay_report.py` (about 26-44 and 528-570).

This is card 1-P4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## files

`tests/support/pause_resume.py`, `tests/support/session_turns.py`, `tests/support/code_evolution_task.py`, `tests/support/best_of_n_parts.py`, `tests/kernel/robustness_topologies.py`, `tests/assay/case_results.py`, and each test file named above, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-p4 -b card/p4 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-p4`. Run `uv sync --extra dev` there once. Commit on `card/p4` and push it (`git push -u origin card/p4`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run pytest` over exactly the test files named above, once before (the count) and once after. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The check-3 grep prints nothing. Every file named above passes, and the collected test count of those files is the same before and after (record both).

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `b8f9cfb6`: six modules hold what tests had shared out of test files; the check-3 grep prints nothing; the eleven files collect 88 before and after (85 passed, 3 expected failures). Its new modules declare short names (`pause_resume.py`, `robustness_topologies.py`); sprint 45 renames them.
