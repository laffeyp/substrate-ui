---
id: 125
card: agent library A4
status: closed
pass_kind: functional
---

# Sprint 125 — agent library A4

## scope

The plan's row, verbatim:

> **A4. Model adapters split.** `models.py`, `ensemble.py`, `rate_limit.py`, `harness_streams.py` (less `:73–88`) to section 1's modules. Move. Gates: `tests/models/`, `test_harness_stream_283.py`, `test_ollama_astream_tools.py`, `test_capability_protocols_400.py`.

This card does that and nothing else. Stage 3 has merged (the kernel split and closed, `record_views/`, `agents/model_call.py`, the public API in `substrate/__init__.py`); line numbers in the row date from before it, so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

The gates the row names, and the test files of the code this card changes: the ones that import a changed module directly. Name them in the signal report. Run no other test. Never run the full suite or every gate; that happens once, at the stage's end. Also `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-model-adapters-split -b card/model-adapters-split modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`), make `card/model-adapters-split-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Write logs and lists to `/private/tmp/claude-501/s/562307510800/scratchpad/model-adapters-split/`, a folder of this card's own. Push both; merge neither; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add rows only for new modules; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports has no leading underscore. One or two import lines added to an already-oversized file are fine; anything more is reported, not squeezed. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour. No background job left running when you finish.

## signal report

Each commit hash; each command's exit code and last line; the test files run; the registry rows.

## close

Closed 2026-12-11. substrate `98a177dd`, substrate-ui `2ba9a89a`: `models.py` became `agents/model_capabilities.py`, `agents/deterministic_responder.py`, `agents/ollama/{connection,responder,introspection}.py` and `agents/command_line/responder.py`; `ensemble.py`, `rate_limit.py` and `harness_streams.py` moved to `agents/` (the MCP names stay until A5); A14's redundant `import os` is gone. 265 tests in `tests/models` and the importing files pass; `mypy --strict`, three import contracts and ruff pass. The merge set the boundary path count to 41 (A3 and A4 each added one). Open, sprint 134: `substrate/models/__init__.py` still re-exports every moved name, a second home for each (ruling 24). Moved docstrings still name `session`, `daemon` and `mcp` (plan check 3); A13, A17 and A18 rewrite them.
