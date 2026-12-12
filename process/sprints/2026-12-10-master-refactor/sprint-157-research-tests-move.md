---
id: 157
card: substrate tests 1-M4
status: pending
pass_kind: functional
---

# Sprint 157 — the research tests move to research/tests

## scope

Row M4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). This is substrate tests 1-M4, the row `**M4. Research.**`. R1, R3, R4 and R6 have merged: the research is in substrate's top-level `research/`, its scripts in `research/scripts/`. Its tests still sit in `tests/assay/` and `tests/topologies/swebench_solver/`. Move every test of research code by `git mv` to `research/tests/` (mirroring `research/`'s folders), with the conftest and the support they alone use; nothing is copied. Then run R4's and R6's row gate, `uv run pytest research/tests`, and report its result. Tests of code that is not research stay. Another builder moves the agent-library tests at the same time; leave `tests/models/`, `tests/topologies/tool_loop/` and `tests/agents/` alone. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-research-tests-move -b card/research-tests-move modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/research-tests-move.json`), branch `card/research-tests-move-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/research-tests-move/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink; a new line over 100 columns is fixed, never held. The close lists every test file run by path, not a count. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

