---
id: 140
card: A13
status: closed
pass_kind: functional
---

# Sprint 140 — the capability Protocols state what an adapter declares

## scope

Row A13 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). The Protocols are in `substrate/agents/model_capabilities.py` (A4). Sprint 125 left moved docstrings there and in `agents/command_line/` naming `session`, `daemon` and `mcp` (agent-library check 3); clear them in the files this row touches. A12 (sprint 137) has merged: `ProviderStatusError` is in `agents/model_call.py`. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-capability-protocols -b card/capability-protocols modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/capability-protocols.json`), branch `card/capability-protocols-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/capability-protocols/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. Commit `617a5180`: each capability Protocol's docstring names only its members; `DriverMetadata` is `CommandMetadata` (callers in `session/topology.py`, `session/transcript.py` and two tests follow); `DeterministicResponder` and `CliResponder` report `type(self).__name__` as the usage model; the session, daemon and stage wording leaves `model_capabilities.py`, `deterministic_responder.py` and `command_line/responder.py`. The two gate files pass (10); 465 tests in the 99 importing files pass; `test_realmodel_tool_spawn.py`'s delegate test failed 2 of 7 times on a live model hitting its 220-token cap, a path this card does not touch. `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Check 6 still hits the renames A18 owns. Checks pass on the merged tree.
