---
id: 154
card: A20
status: closed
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


## close

Closed 2026-12-11. Commit `4e527027`: on `final=True`, `model_step` in `agents/tool_loop/model_step.py` sends one `respond` with the task, the results so far and a line saying the budget is spent and no tool may be called, and offers no tools; the reply is the `FinalAnswer`, for native and text responders alike, as the docstrings said. Test written first in a new file, `tests/topologies/tool_loop/test_tool_loop_wrap_up.py` (red before the fix: `[2] != [wrapped up: the sum is 2]`), so `test_tool_loop_topology.py` stays under its 725-line baseline. No committed record changed; the golden master passes (17). `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Open for stage 5: `session/topology.py:537` keeps its own wrap-up, which returns the last tool output. Checks pass on the merged tree.
