---
id: 138
card: A22
status: closed
pass_kind: functional
---

# Sprint 138 — inspect_record paging keeps its filter and refuses a bad cursor

## scope

Row A22 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). `inspect_record` now lives in `substrate/agents/tools/record_tools.py` (sprint 131). A defect card: write the failing test first, then the fix. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-inspect-record-paging -b card/inspect-record-paging modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/inspect-record-paging.json`), branch `card/inspect-record-paging-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/inspect-record-paging/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

## close

Closed 2026-12-11. Commit `cf775b58`: the `inspect_record` cursor carries `time_range`, so paging keeps the filter; a tampered cursor or one signed with another key raises `ValueError("inspect_record: invalid cursor")` instead of answering `ok: false`. Tests written first and seen failing: `test_tampered_cursor_raises`, `test_cursor_signed_with_another_key_raises`, `test_paging_keeps_time_range`; the four tampered-cursor rows of `tests/fixtures/tool_args/substrate_tools.json` pin the raise. 222 tests in the three importing files pass; `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Checks pass on the merged tree.
