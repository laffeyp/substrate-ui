---
id: 153
card: A17
status: closed
pass_kind: functional
---

# Sprint 153 — the background table names neither the daemon nor the session

## scope

Row A17 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). A defect card: write the failing test first. The table is `substrate/agents/tools/background_tasks.py` (A6). Two other builders run at the same time, on the research scripts and on `agents/tool_loop/`; leave both alone. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-background-table-names -b card/background-table-names modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/background-table-names.json`), branch `card/background-table-names-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/background-table-names/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `c39f4508`, substrate-ui `2cf91976`: `TaskTable(base)` takes its folder from its caller (the daemon's `app.tasks`, `session/runs/build.py`, `review.py` and the demo generator each pass one); `stop`, `stop_owner` and `stop_all` take their reason; the unknown-task error and the docstrings name neither the daemon nor the session; a foreground `bash` call that leaves nothing running discards its files, except a file a cut marker names. Tests written first (5 of 7 red before the fix); the 30 importing files pass (636); on the merge the two substrate-ui daemon task tests pass and the registry row names who holds the table. `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Plan check 3 still matches Python's own `daemon=True` and `start_new_session=True` keywords; model-facing suite text naming "this session" stays for A18.
