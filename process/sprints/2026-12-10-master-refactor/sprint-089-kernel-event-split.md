---
id: 89
card: building blocks B2
status: pending
pass_kind: functional
---

# Sprint 89 — building blocks B2

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B2. `kernel/event.py` into `lifecycle.py` and `envelope.py`; `build_envelope` joins `envelope.py`.** Move. Owners: the lifecycle vocabulary; the frame. `LIFECYCLE_STRUCT_BY_KIND` moves with the structs. Gate: `tests/kernel/test_lifecycle_structs_366.py`, `tests/kernel/test_vocabulary_parity_394.py`, and `substrate replay --level 2` on every committed `ci_mode.record` gives identical output.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-kernel-event-split -b card/kernel-event-split modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-kernel-event-split`. Run `uv sync --extra dev` there once. Commit on `card/kernel-event-split` and push it (`git push -u origin card/kernel-event-split`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

uv run pytest tests/kernel/test_lifecycle_structs_366.py tests/kernel/test_vocabulary_parity_394.py -q; and `uv run substrate replay --level 2` on every committed `ci_mode.record` (find them with `git ls-files '*ci_mode.record'`), output identical before and after. Nothing else.





## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.
