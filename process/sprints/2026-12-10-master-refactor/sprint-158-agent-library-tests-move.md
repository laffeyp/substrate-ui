---
id: 158
card: substrate tests 1-M3
status: pending
pass_kind: functional
---

# Sprint 158 — the agent library tests move to tests/agents

## scope

Row M3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). This is substrate tests 1-M3, the row `**M3. Agent library.**`. The agent library is in `src/substrate/agents/`; its tests sit in `tests/models/`, `tests/topologies/tool_loop/` and elsewhere. Move them by `git mv` to `tests/agents/`, mirroring `src/substrate/agents/`'s folders, splitting a file only where its halves test different modules; helpers both halves use go once to `tests/support/`. Tests are placed by what they test, never to hold a count: `tests/topologies/tool_loop/test_tool_loop_wrap_up.py` (sprint 154) was put in its own file only to keep `test_tool_loop_topology.py` under 725 lines; place each test by its subject, and if a file then runs over its baseline, split it by subject. Another builder moves the research tests at the same time; leave `tests/assay/` and `tests/topologies/swebench_solver/` alone. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-agent-library-tests-move -b card/agent-library-tests-move modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/agent-library-tests-move.json`), branch `card/agent-library-tests-move-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/agent-library-tests-move/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink; a new line over 100 columns is fixed, never held. The close lists every test file run by path, not a count. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

