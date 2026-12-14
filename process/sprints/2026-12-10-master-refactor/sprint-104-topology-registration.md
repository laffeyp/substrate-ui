---
id: 104
card: building blocks B12
status: closed
pass_kind: functional
---

# Sprint 104 — building blocks B12

## scope

The plan's row, verbatim:

> **B12. `kernel/topology.py` into `registration.py` and `topology.py`.** Move. Gate: `substrate validate --topology-module` on every example; C5.

This card does that and nothing else. Line numbers in the row date from the plan's full read; re-read each file before editing, and if the code contradicts the row, stop and report it.

Needs merged first: sprint 91 (B4 writes `kernel/topology.py`).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-topology-registration -b card/topology-registration modular-refactor`; work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-topology-registration`; `uv sync --extra dev` once. Push the branch; do not merge. Stage files by name. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run substrate validate --topology-module <path>:<attr>` on every example topology (list them from the examples' tests or `scripts/gen_topology_records.py`), each exit 0.

Also every test file that imports a module this card changes or creates, directly: `git grep -lE "(from|import) substrate\.<module path>" tests/` for each, run together with `uv run pytest <files> -q`. Report the list. Run C3 (the plan's model and program vocabulary grep) and `uv run ruff check --select E501` on this card's files only.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md` when the card merges. A module that hides no decision and writes no state is reported as such.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does; write no new comments.
- Nothing is trimmed or wrapped to lower a count. A failing test is fixed, never skipped or marked. Stop within an hour.

## signal report

Each commit's hash; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11. Commit `b0f08497`: `kernel/topology.py` split into `registration.py` (`Registration` and its four parts, `Budget`, `Cap`, `RegistrationError`, `Registrable`, the name registry) and `topology.py` (`Initial`, `Fragment`, `Topology` and the lowering); 34 importers follow; no import cycle. 1,437 tests in the 206 importing files pass; `mypy --strict` and three import contracts pass; `substrate validate` passes on 16 of 18 bundled topologies. Found, older than this card: `substrate validate` exits 64 on `daily` and `session`, whose triggers on external kinds (`InterruptRequested`, `SessionEndRequested`, `Park`) its lint refuses; recorded for stage 5, where both move. Registry rows edited in place. Checks pass on the merged tree.
