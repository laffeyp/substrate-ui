---
id: 143
card: E5
status: closed
pass_kind: functional
---

# Sprint 143 — the topology patterns move to agents/patterns

## scope

Row E5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). Master ruling 1. The research in substrate's top-level `research/` imports `coding_flow` and `best_of_n`; repoint it. Another builder splits the tool loop at the same time; stay out of `topologies/tool_loop/`. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-patterns-move -b card/patterns-move modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/patterns-move.json`), branch `card/patterns-move-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/patterns-move/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `b19ccffc`, substrate-ui `eac4e838`: `best_of_n`, `code_review` and `coding_flow` (with its gate and task) move by `git mv` to `agents/patterns/`, with `code_review`'s committed record; every caller, `substrate_boundary.py` and the boundary fixture follow; `coding_flow` stops re-exporting the `best_of_n` types. 775 tests in 43 named and importing files pass; `npx tsx scripts/smallest_test_set.ts --base 74692cde --run` exits 0 and picks nothing, and `test_topology_pressure.py` after its record path was fixed. On the merge `test_record_read_model_457` counts 17 committed records, not 18: the `swebench_repair` record left with the research in R1. `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass on the merged pair. The pattern tests move to `tests/agents/patterns/` in substrate tests 2-R1.
