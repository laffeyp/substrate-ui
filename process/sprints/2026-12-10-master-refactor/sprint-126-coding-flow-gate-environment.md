---
id: 126
card: building blocks E2
status: closed
pass_kind: functional
---

# Sprint 126 — building blocks E2

## scope

The plan's row, verbatim:

> **E2. Defect: a pattern imports the program's interpreter helper.** Rewrite of `coding_flow/gate.py:125-141`. `run_gate` takes `environment: Mapping[str, str] | None`; `_gate_env` builds PATH from the running interpreter only. The daemon passes `own_interpreter_env()` when it runs a gate. Gate: `tests/topologies/test_coding_flow*.py`; C3.

This card does that and nothing else. Stage 3 has merged (the kernel split and closed, `record_views/`, `agents/model_call.py`, the public API in `substrate/__init__.py`); line numbers in the row date from before it, so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

The gates the row names, and the test files of the code this card changes: the ones that import a changed module directly. Name them in the signal report. Run no other test. Never run the full suite or every gate; that happens once, at the stage's end. Also `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-coding-flow-gate-environment -b card/coding-flow-gate-environment modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`), make `card/coding-flow-gate-environment-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Write logs and lists to `/private/tmp/claude-501/s/562307510800/scratchpad/coding-flow-gate-environment/`, a folder of this card's own. Push both; merge neither; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add rows only for new modules; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports has no leading underscore. One or two import lines added to an already-oversized file are fine; anything more is reported, not squeezed. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour. No background job left running when you finish.

## signal report

Each commit hash; each command's exit code and last line; the test files run; the registry rows.

## close

Closed 2026-12-11. Commit `fad5c506`: `coding_flow/gate.py`'s `gate_environment(environment)` builds PATH from the running interpreter and no longer imports `cli.interpreter`; `run_gate`, `coding_flow_topology` and `code_evolution_topology` take an `environment`; `assay/coding.py` passes `own_interpreter_env()`, the one layers exception left (`assay.coding -> cli.interpreter`) until R1 and B17. No daemon code runs a gate today. A new test shows the gate runs in the environment it is given; the coding-flow, interpreter-home and assay-coding tests pass on the merged tree; `mypy --strict`, three import contracts, ruff and the size, name and private-import checks pass.
