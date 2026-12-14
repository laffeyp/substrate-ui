---
id: 134
card: agent library A4, the second home goes
status: closed
pass_kind: functional
---

# Sprint 134 — substrate.models stops re-exporting what moved

## scope

A4 (sprint 125) moved the model adapters to `substrate/agents/` but left `substrate/src/substrate/models/__init__.py` re-exporting every moved name, so each name has two homes (master ruling 24: nothing exists twice). Repoint every importer of those names from `substrate.models` to the module in `substrate.agents` that defines them, and remove the re-exports. What is left in `substrate/models/` after that (the MCP names in `harness_streams.py` until A5) stays. Imports only; no code changes. substrate-ui's `substrate_boundary.py` follows in its own branch. Runs alone: other cards that repoint importers wait.

## the tests to run

The test files that import a module this card changes directly; `tests/test_substrate_ui_boundary_contract.py` with its counts kept true; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`. Before finishing, run substrate-ui's `scripts/check_file_size.py`, `check_names.py` and `check_private_imports.py` with your substrate branch as their `../substrate`. No other test; never the full suite.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-models-reexports -b card/models-reexports modular-refactor`; `uv sync --extra dev`. substrate-ui: `card/models-reexports-ui`, `node_modules` symlinked, commit with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/models-reexports/`. Push both; merge neither. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. One or two import lines on an oversized file are fine. Stop within an hour. Leave no background job running.

## signal report

Both commit hashes; each command's exit code and last line; the number of importers repointed.

## close

Closed 2026-12-11. substrate `72f0e807`, substrate-ui `d0361108`: `substrate/models/__init__.py` holds only `DriverFamily` and `DriverParamKey`; 120 importers (124 statements) and `substrate_boundary.py` take the 16 moved names from `substrate.agents`. The boundary contract keeps 117 names across 45 paths. 1006 tests in the changed and importing files pass; `mypy --strict`, three import contracts, ruff and the size, name and private-import checks pass on the merged pair.
