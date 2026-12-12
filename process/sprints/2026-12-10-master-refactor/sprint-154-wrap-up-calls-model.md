---
id: 154
card: A20
status: pending
pass_kind: functional
---

# Sprint 154 — the wrap-up step calls the model

## scope

Row A20 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). A defect card: write the failing test first. The loop is `substrate/agents/tool_loop/{model_step,tool_runner,topology}.py` (A10, A8); the calculator demo is `examples/tool_loop/calculator.py`. If a committed record changes, run `test_record_read_model_457.py`, `test_golden_master_18_360.py` and `test_topology_pressure.py` and show the name-mapped replay. Two other builders run at the same time, on the research scripts and on `agents/tools/background_tasks.py`; leave both alone. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-wrap-up-calls-model -b card/wrap-up-calls-model modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/wrap-up-calls-model.json`), branch `card/wrap-up-calls-model-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/wrap-up-calls-model/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

