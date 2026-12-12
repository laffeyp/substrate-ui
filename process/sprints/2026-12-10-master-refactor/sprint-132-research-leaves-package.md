---
id: 132
card: building blocks R1
status: closed
pass_kind: functional
---

# Sprint 132 — building blocks R1

## scope

The plan's row, verbatim:

> **R1. The research leaves the package.** Move. Every row to `research/`, with `swebench_timeouts.json`. Docstrings citing `substrate.api` and `substrate.models` (`assay/__init__.py:11-13`, `oracle.py:29`) are rewritten; SPDX headers added to `solve_and_grade.py` and `firewall.py`. Gate: `uv run pytest tests/research`; C9; C11.

This card does that and nothing else. Stage 3 has merged (the kernel split and closed, `record_views/`, `agents/model_call.py`, the public API in `substrate/__init__.py`); line numbers in the row date from before it, so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

The gates the row names, and the test files of the code this card changes: the ones that import a changed module directly. Name them in the signal report. Run no other test. Never run the full suite or every gate; that happens once, at the stage's end. Also `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-research-leaves-package -b card/research-leaves-package modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`), make `card/research-leaves-package-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Write logs and lists to `/private/tmp/claude-501/s/562307510800/scratchpad/research-leaves-package/`, a folder of this card's own. Push both; merge neither; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add rows only for new modules; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports has no leading underscore. One or two import lines added to an already-oversized file are fine; anything more is reported, not squeezed. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour. No background job left running when you finish.

## signal report

Each commit hash; each command's exit code and last line; the test files run; the registry rows.

## close

Closed 2026-12-11 with sprint 135. substrate `6c1d6a50`, substrate-ui `3994180e`: the research leaves `src/substrate` for `research/` (assay, swebench, the solver); the `swebench_repair` topology leaves the registry, which holds 17; `assay.cells` leaves the boundary, and `read_meta` and `read_rows` from `assay_format` join it. On the merge `research/assay/coding.py` regained E2's `own_interpreter_env` import, and the `assay.coding` layers exception went with the package. `tests/assay`, `tests/topologies/swebench_solver`, the boundary contract and `test_to_registration_464` pass (530); `mypy --strict`, three import contracts, ruff and the size, name and private-import checks pass. Plan check C11 line 3 still hits the research's `coding_flow` and `best_of_n` imports until E5; line 4 hits scripts until R6.
