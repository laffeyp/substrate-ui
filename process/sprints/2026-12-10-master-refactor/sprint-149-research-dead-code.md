---
id: 149
card: R4
status: closed
pass_kind: functional
---

# Sprint 149 — dead research code goes

## scope

Row R4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). Code with no use is deleted (master ruling 23). R1 and R3 moved the research to substrate's top-level `research/`: `_repair_and_grade_topology_from_payload` is now in `research/swebench/arms.py`. For each keep-or-delete the row asks, read the callers and decide by whether anything but a test uses the code; state each decision with its grounds in the report. Another builder changes the rate limiter at the same time; the two share no file. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-research-dead-code -b card/research-dead-code modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/research-dead-code.json`), branch `card/research-dead-code-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/research-dead-code/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `10c55a7d`, substrate-ui `755b7952`: deleted, because nothing but tests used them (ruling 23): `_repair_and_grade_topology_from_payload`, `solver/select.py`, `solver/reproduction.py`, `solver/reproduction_validation.py`, `solver/localize_elements.py`, `select_exec_validate_factory` with `run_one`, `resolve_regression`, `reproduction_status` and `TestRunner`, and their tests. Kept: `passed_tests` and `parse_test_outcomes` (`suite.py` calls them); `regression_held` and `regression_passed`, whose only other users are scripts under `_deprecated/`; the record types, which stored records carry. `make_regression_planner` and its helpers now have only tests and `_deprecated/` as users, for the card that deletes `_deprecated/`. The row's gate `pytest tests/research` cannot run: the research tests still live under `tests/assay/` and `tests/topologies/swebench_solver/`. 37 tests in the six importing files pass; `smallest_test_set.ts` picks nothing; `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass; the E501 list loses six files. On the merge the comments in `suite.py` and `solver/__init__.py` stop describing the deleted SELECT phase.
