---
id: 89
card: building blocks B2
status: closed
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

uv run pytest tests/kernel/test_lifecycle_structs_366.py tests/kernel/test_vocabulary_parity_394.py -q; and `uv run substrate replay --level 2` on every committed `ci_mode.record` (find them with `git ls-files '*ci_mode.record'`), output identical before and after.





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

Closed 2026-12-11. Commit `549d0d77` with two follow-ups: `kernel/lifecycle.py` (the twelve lifecycle structs, the manifest structs, `Fingerprint`, `LIFECYCLE_STRUCT_BY_KIND`) and `kernel/envelope.py` (`ProducerRef`, `BlobRef`, `Event`, `Subscription`, and `build_envelope` from `bus.py`); `kernel/event.py` keeps only the model types until B6. `substrate replay --level 2` identical on all 18 committed records; 360 dependent tests pass. Follow-ups: `from_envelope`'s locals renamed to full words; the false comment in `test_vocabulary_parity_394.py` restated; substrate-ui's `substrate_boundary.py` imports the new paths; the names baseline entry moved from `event.py` (4) to `envelope.py` (2: `ProducerRef`, `BlobRef`, public names for B15). Registry: `kernel/envelope.py`, the Event frame, hides the one on-disk envelope shape, writes no state; `kernel/lifecycle.py`, the lifecycle event, hides the lifecycle and manifest structs, writes no state.
