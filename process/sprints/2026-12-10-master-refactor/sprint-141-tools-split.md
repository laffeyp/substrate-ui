---
id: 141
card: A6
status: closed
pass_kind: functional
---

# Sprint 141 — the tools move to agents/tools

## scope

Row A6 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). `agents/tools/` already holds `tool.py` (A3) and `record_tools.py` (A9). Every importer of the moved names is repointed and `substrate/tools/` keeps nothing it moved. This card runs alone. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-tools-split -b card/tools-split modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/tools-split.json`), branch `card/tools-split-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/tools-split/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `26076012`, substrate-ui `2d06772f`: `agents/tools/` gains `tool_arguments.py`, `file_tools.py`, `image_tools.py`, `web_tools.py`, `shell_tool.py`, `suite.py` (`file_and_shell_suite`) and `background_tasks.py`; `tool.py` gains the library tool names, `as_boolean` and `resolve_path`. `substrate/tools/tools.py` keeps the calculator, the program's tool names, `full_suite` and `FULL_SUITE` (A7 deletes the last two; A8 moves the calculator). `TOOL_NAME_INSPECT_RECORD` has one home. Every importer and `substrate_boundary.py` follow. Files over 500 lines fall from 25 to 23. The six row gates and 90 importing test files pass; the slash-command tests pass on the merged pair; `test_realmodel_tool_spawn.py`'s delegate test fails the same on the tree before the card. `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass.
