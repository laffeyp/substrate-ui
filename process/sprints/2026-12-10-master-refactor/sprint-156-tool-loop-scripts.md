---
id: 156
card: A26
status: pending
pass_kind: functional
---

# Sprint 156 — the tool-loop scripts follow the library

## scope

Row A26 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). Stage 4 moved the loop to `agents/tool_loop/`, the tools to `agents/tools/`, the calculator to `examples/tool_loop/calculator.py`, and (R6) the agency scorer to `research/assay/agency.py`. The scripts named in the row still import paths that have moved (`substrate.session.delegate` in `run_tool_agent.py`, among others). Another builder works on `agents/tool_loop/` at the same time; leave it alone. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-tool-loop-scripts -b card/tool-loop-scripts modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/tool-loop-scripts.json`), branch `card/tool-loop-scripts-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/tool-loop-scripts/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink; a new line over 100 columns is fixed, never held by a baseline. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

