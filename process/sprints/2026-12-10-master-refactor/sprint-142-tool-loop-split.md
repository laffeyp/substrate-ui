---
id: 142
card: A10
status: closed
pass_kind: functional
---

# Sprint 142 — the tool loop splits into model step, tool runner and topology

## scope

Row A10 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). A2 moved the loop's Event kinds to `agents/tool_loop/events.py`; A6 (sprint 141) moved the tools under `agents/tools/`. The loop itself is in `topologies/tool_loop/__init__.py` today. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-tool-loop-split -b card/tool-loop-split modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/tool-loop-split.json`), branch `card/tool-loop-split-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/tool-loop-split/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `5c0c5046`, `0bac6b98`; substrate-ui `3b338a7c`: `agents/tool_loop/` gains `model_step.py` (`model_step`), `tool_runner.py` (`tool_runner`, `emit_tool_progress`, `build_tool_context`) and `topology.py` (`tool_loop_topology`, tools required). `topologies/tool_loop/__init__.py` falls from 607 lines to a wrapper that supplies the calculator as default tools; the name lives twice until A8 moves the calculator and deletes the wrapper. The demo policies (`script`, `walkthrough`, the calculator branch) stay in `model_step` until A8. The committed calculator record is regenerated; only two producer qualnames change, and a name-mapped replay shows zero divergences. 83 tests in the 14 named and importing files pass; `smallest_test_set.ts` picks nothing; `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass on the merged pair.
