---
id: 101
card: building blocks B5
status: closed
pass_kind: functional
---

# Sprint 101 — building blocks B5

## scope

The plan's row, verbatim:

> **B5. `kernel/bus.py` splits: `subscription_index.py` and `firing.py`.** Move. `firing.py` constructs and owns the six firing fields (built today in `Bus.__init__`, `bus.py:234-243`) and `_eval_triggers`/`_quarantine` (634-768); the Bus calls `firing.evaluate(event, ctx)` in step 5 and reads `firing.quarantined_count` for the writer-stats sample (345), never the set. Input resolution (431-568) moves to `producer_input.py`. The Bus keeps admission and the cycle. Spec: technical §6.2 (the six steps), §6.5, §10. Gate: conformance checks 1, 2, 8, 17; `tests/kernel/test_subscription_index_370.py`, `tests/kernel/test_liveness.py` (no `test_bus*.py` exists); check 14 (bus bytes identical with diagnostics on and off).

This card does that and nothing else. Line numbers in the row date from the plan's full read; re-read each file before editing, and if the code contradicts the row, stop and report it.

Needs merged first: sprint 89 (B2 writes `kernel/bus.py`).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-bus-split -b card/bus-split modular-refactor`; work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-bus-split`; `uv sync --extra dev` once. Push the branch; do not merge. Stage files by name. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run substrate conformance`, checks 1, 2, 8, 14 and 17; `uv run pytest tests/kernel/test_subscription_index_370.py tests/kernel/test_liveness.py -q`.

Also every test file that imports a module this card changes or creates, directly: `git grep -lE "(from|import) substrate\.<module path>" tests/` for each, run together with `uv run pytest <files> -q`. Report the list. Run C3 (the plan's model and program vocabulary grep) and `uv run ruff check --select E501` on this card's files only.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md` when the card merges. A module that hides no decision and writes no state is reported as such.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does; write no new comments.
- Nothing is trimmed or wrapped to lower a count. A failing test is fixed, never skipped or marked. Stop within an hour.

## signal report

Each commit's hash; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11. Commit `c152c3ff` merged onto the tip: `kernel/bus.py` keeps admission, the cycle and the append path; `subscription_index.py` holds `SubscriptionIndex`; `firing.py` holds `Firing` (the six firing fields, evaluation and quarantine), which writes the Bus's queues only through two callables; `producer_input.py` holds `producer_input`. The merge pointed the new modules at B1's `kinds` and B7's `record_writer`, and spelled out `blob_reference`. Conformance checks 1, 2, 8, 14 and 17 pass; 564 kernel, conformance, record and command-line tests pass; `mypy --strict`, three import contracts and the size, name and private-import checks pass. `_resolved_input_fields` has no caller: a delete for a later card.
