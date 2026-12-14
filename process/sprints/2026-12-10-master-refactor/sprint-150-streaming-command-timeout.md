---
id: 150
card: A16
status: closed
pass_kind: functional
---

# Sprint 150 — a streaming command-line call has a timeout and owns its stdin writer

## scope

Row A16 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). A defect card: write the failing test first. The command-line adapter is `substrate/agents/command_line/responder.py` (A4). Two other builders run at the same time, on `agents/tools/image_tools.py` and on the research scripts; the three share no file. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-streaming-command-timeout -b card/streaming-command-timeout modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/streaming-command-timeout.json`), branch `card/streaming-command-timeout-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/streaming-command-timeout/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. Commit `dbc432e7`: `CliResponder.astream` in `agents/command_line/responder.py` takes one deadline from its timeout; each stdout read, the exit wait and the stderr read run against what is left, and on expiry the process group is killed and the call raises "timed out after Ns". The stdin writer task is held, cancelled on the kill path and awaited on every path. A streaming `arespond` inherits both. Tests written first, two of them hanging to pytest's 30 s limit before the fix: a sleeping CLI times out; one given a 20 MB prompt times out and leaves no stray task; one that finishes in time replies. The 16 files that import the responder pass (76); `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Checks pass on the merged tree.
