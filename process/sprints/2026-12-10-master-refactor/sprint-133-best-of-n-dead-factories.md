---
id: 133
card: building blocks E4, its best_of_n half
status: closed
pass_kind: functional
---

# Sprint 133 — best_of_n's two dead factories go

## scope

`seeder_factory` and `select_first_judge_factory` in `substrate/src/substrate/topologies/best_of_n/__init__.py` (near lines 60 and 70, listed in `__all__` near 52-53) have no caller in `src` or `tests` (ruling 23: code with no use is deleted). Delete both, their `__all__` entries, and the two docstring sentences that name them (near lines 145 and 157). `tests/golden/name_map_best_of_n_verified_380.json` and `name_map_swebench_repair_384.json` hold `seeder_factory.<locals>.<lambda>` as old-name keys: read the test that uses each map; if the key only renames history, it stays; if a test fails without the function, report it.

## the tests to run

The tests that import `substrate.topologies.best_of_n` directly, and the two name-map tests. No other test; never the full suite. `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-best-of-n-dead -b card/best-of-n-dead modular-refactor`; `uv sync --extra dev`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/best-of-n-dead/`. Push; do not merge. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## signal report

The commit hash; each command's exit code and last line; the test files run.

## close

Closed 2026-12-11. Commit `531d3ee4`: `seeder_factory`, `select_first_judge_factory` and the `_Factory` alias they alone used are deleted, with their `__all__` entries and docstring sentences; the registry row drops them. The name-map goldens keep their old-name keys, which only rename history; both declared tests pass. 19 tests in the five importing files pass; `mypy --strict`, three import contracts and ruff pass.
