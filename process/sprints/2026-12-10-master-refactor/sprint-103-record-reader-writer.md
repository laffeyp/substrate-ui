---
id: 103
card: building blocks B7
status: closed
pass_kind: functional
---

# Sprint 103 — building blocks B7

## scope

The plan's row, verbatim:

> **B7. `kernel/log/record.py` into `record_writer.py` and `record_reader.py`.** Move. The writer owns segment files and `manifest.json`; the reader writes only the hot segment's truncation in `recover_open_segment` and `recover_and_read`. Gate: conformance check 16; C5.

This card does that and nothing else. Line numbers in the row date from the plan's full read; re-read each file before editing, and if the code contradicts the row, stop and report it.

Needs merged first: none.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-record-reader-writer -b card/record-reader-writer modular-refactor`; work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-record-reader-writer`; `uv sync --extra dev` once. Push the branch; do not merge. Stage files by name. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run substrate conformance`, check 16.

Also every test file that imports a module this card changes or creates, directly: `git grep -lE "(from|import) substrate\.<module path>" tests/` for each, run together with `uv run pytest <files> -q`. Report the list. Run C3 (the plan's model and program vocabulary grep) and `uv run ruff check --select E501` on this card's files only.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md` when the card merges. A module that hides no decision and writes no state is reported as such.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does; write no new comments.
- Nothing is trimmed or wrapped to lower a count. A failing test is fixed, never skipped or marked. Stop within an hour.

## signal report

Each commit's hash; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11 through sprint 109, which rebased commit `9e614972` onto the merged tree.
