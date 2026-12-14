---
id: 95
card: building blocks B14a
status: closed
pass_kind: functional
---

# Sprint 95 — building blocks B14a

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B14a. `assay_format.py`.** Move, ruling 5. From `assay/cells.py`: `read_meta`, `read_rows`, `read_cases_sidecar`, `provenance_status`, `CODING_ASSAY_KIND`, `SWEBENCH_ASSAY_KIND`; from `assay/oracle.py`: `Verdict`; from `assay/swebench.py`: the `REASON_*` constants and `classify_reason_string`; from `assay/run.py`: `CellSource`. The research imports them from here; `report.py:34` no longer imports SWE-bench. Gate: `tests/assay/test_assay_cells.py`; the report of a stored cells file is byte-identical.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-assay-format -b card/assay-format modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-assay-format`. Run `uv sync --extra dev` there once. Commit on `card/assay-format` and push it (`git push -u origin card/assay-format`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

uv run pytest tests/assay/test_assay_cells.py -q; the report of a stored cells file is byte-identical before and after.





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

Closed 2026-12-11, after sprint 107. Commit `159dc9cb` with a follow-up: `assay_format.py` holds the cells row, meta and sidecar readers, `Verdict`, `CellSource`, the assay kinds, the `REASON_*` set and `classify_reason_string`, and `provenance_status`; `report.py` no longer imports SWE-bench. The follow-up points `research/swebench/confirmatory.py` and the confirmatory script at `assay_format`, drops the names each no longer uses, and renames `msg` to `message`. The script stays at its baseline of 522 lines. `tests/assay` passes; the report of all eight stored cells files was byte-identical at the card. Open for later cards: `_HARNESS_REASONS` stays in `swebench.py`; the `CellSource` docstring still says `cells.py` re-exports it. Registry: `assay_format.py`, the assay cell, hides the cells file format and the verdict and reason vocabulary, writes no state. Checks pass on the merged tree.
