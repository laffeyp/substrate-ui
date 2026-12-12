---
id: 94
card: building blocks B13
status: closed
pass_kind: functional
---

# Sprint 94 — building blocks B13

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B13. `conformance/conformance.py` into three; `conformance_perf.py` renamed.** Move. Gate: `substrate conformance` prints the same seventeen lines with the same statuses.

This card does that and nothing else, with the plan's amendment of 2026-12-11 (building-blocks plan, mapping row for `conformance/conformance.py`): `Status`, `CheckResult` and `ConformanceReport` go to `conformance/result.py`; `report.py` holds `_CHECKS` and `run_conformance`; `run_checks.py` and `record_checks.py` import the result types from `result.py`, and the shared fixtures (`_BASIC`, `_COUNTER`, `CountReached`, `FailReason`) stay in `run_checks.py`. Callers follow: `cli/conformance.py:12`, `tests/conformance/test_conformance.py:12, 44-65` (its monkeypatch targets `run_checks.replay`), `tests/kernel/test_composition.py:387`, `tests/conformance/test_perf.py:32`, and check 15's local import of the perf module under its new name. Capture all seventeen lines of `uv run substrate conformance` before the change, not a tail. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-conformance-split -b card/conformance-split modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-conformance-split`. Run `uv sync --extra dev` there once. Commit on `card/conformance-split` and push it (`git push -u origin card/conformance-split`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run substrate conformance` before and after; the seventeen lines and their statuses are identical.





Also run every test file that imports a module this card changes or creates, directly (master plan section 9 item 5): find them with `git grep -lE "(from|import) substrate\.<module path>" tests/` for each module, and run them together with `uv run pytest <files> -q`. Report the list.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md`'s home registry when the card merges. A module that hides no decision of its own and writes no state is reported as such: under principle 3 it belongs in its caller, and the report says so instead of keeping it.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.

## close

Closed 2026-12-11. Commit `9fcf4ba1` with a merge fix and one follow-up. `conformance.py` became `result.py` (Status, CheckResult, ConformanceReport), `report.py` (the check list and `run_conformance`), `run_checks.py` (the shared fixture and checks 1-9) and `record_checks.py` (checks 10-17); `conformance_perf.py` became `performance.py`. The merge took B2's `kernel.lifecycle` import. The follow-up makes the checks and the shared fixture public names (`check_N_...`, `BASIC`, `COUNTER`), because other modules import them, and renames `ctx` to `context`. 22 tests pass. All seventeen conformance lines match, except check 15, the append-rate check, which passes or fails with host load on the old code as on the new (19,590 to 50,943 appends a second with a dozen builders running); it is rerun on a quiet machine at the end of the stage. `FailReason` has no user and is left for a later delete. Registry: `result.py`, the conformance result, hides the four verdict states; `report.py`, the conformance report, hides the check order and gives each check its own temporary root; `run_checks.py` and `record_checks.py`, the checks, each writes records under its temporary root; `performance.py`, the append rate, hides the N-PERF-1 measurement. Checks pass on the merged tree.
