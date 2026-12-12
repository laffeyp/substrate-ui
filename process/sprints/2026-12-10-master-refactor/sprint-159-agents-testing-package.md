---
id: 159
card: substrate tests 2-F1
status: pending
pass_kind: functional
---

# Sprint 159 — the agent library's test package

## scope

Row F1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). This is substrate tests 2-F1, the row `**F1.` in the part-2 plan: `src/substrate/agents/testing/`. Sprint 158 (1-M3) moved the agent library tests to `tests/agents/`; the responder and tool helpers the row names may sit in `tests/support/` under new names (`tests/support/tool_loop.py`, `model_call_stubs.py`, `claude_harness_lines.py`, `harness_stream_replay.py` and others); find them by what they are. Each helper moves once; every importer, in `tests/`, `research/tests/` and substrate-ui, follows; nothing is copied. No product module may import `substrate.agents.testing` (the plan's forbidden contract for `substrate.testing` applies alike). No other builder runs while you work. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-agents-testing-package -b card/agents-testing-package modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/agents-testing-package.json`), branch `card/agents-testing-package-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/agents-testing-package/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink; a new line over 100 columns is fixed, never held. The close lists every test file run by path, not a count. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

