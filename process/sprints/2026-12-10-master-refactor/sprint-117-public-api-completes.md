---
id: 117
card: building blocks B16, completed
status: closed
pass_kind: functional
---

# Sprint 117 — the public API holds the types its own names need

## scope

Sprint 115 wrote `substrate.__all__` (68 names) and `docs/api.md`. A topology cannot be written from public names alone: `Topology`, `Trigger`, `Route` and `Producer` need `Initial`, `Slot`, `Ctx`, `Budget`, `Cap` and the firing policies `Once`, `PerEvent`, `PerKey`, `WhileTrue`; and the public functions return `LiveRecord`, `ReplayResult`, `NarrationLine`, `NarrationSummary` and `TopologyGraph`, which a caller must be able to name. Plan C9 requires examples and research to use public names only. Add these to `__all__` and give each a `### ` section in `docs/api.md` (one sentence: what it is, where it lives). Add no name beyond what a listed name takes or returns. Fix the stale counts in the header and comments of `tests/substrate_ui_boundary_names.py` to the true numbers.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-public-api-completes -b card/public-api-completes modular-refactor`; `uv sync --extra dev`. Push the branch; do not merge. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the tests to run

C8 (`docs/api.md` names equal `substrate.__all__`); `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run pytest tests/test_substrate_ui_boundary_contract.py -q`. Nothing else.

## the rules

- Write no comments beyond the `docs/api.md` sentences. Stop within an hour.

## signal report

The commit hash; each command's exit code and last line; the names added.

## close

Closed 2026-12-11. Commit `a1334c7b` with a follow-up: `__all__` grows from 68 to 84: the types a topology needs (`Initial`, `Slot`, `Ctx`, `Budget`, `Cap`, `Once`, `PerEvent`, `PerKey`, `WhileTrue`) and the types the public functions return (`LiveRecord`, `ReplayResult`, `NarrationLine`, `NarrationSummary`, `TopologyGraph`, and in the follow-up `RunGraph` and `Explanation`); each has a line in `docs/api.md`; C8 holds. The boundary names file states its true counts (118 pairs, 39 paths). `mypy --strict`, three import contracts and the boundary contract pass.
