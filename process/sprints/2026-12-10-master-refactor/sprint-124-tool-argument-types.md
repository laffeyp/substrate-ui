---
id: 124
card: agent library A3
status: closed
pass_kind: functional
---

# Sprint 124 — agent library A3

## scope

The plan's row, verbatim:

> **A3. Fields: tool and argument types.** `Tool`, `ToolContext`, `ToolCancelled` to `tools/tool.py`; each argument Struct to the module that owns its body. Move.

This card does that and nothing else. Stage 3 has merged (the kernel split and closed, `record_views/`, `agents/model_call.py`, the public API in `substrate/__init__.py`); line numbers in the row date from before it, so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

The gates the row names, and the test files of the code this card changes: the ones that import a changed module directly. Name them in the signal report. Run no other test. Never run the full suite or every gate; that happens once, at the stage's end. Also `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-tool-argument-types -b card/tool-argument-types modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`), make `card/tool-argument-types-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Write logs and lists to `/private/tmp/claude-501/s/562307510800/scratchpad/tool-argument-types/`, a folder of this card's own. Push both; merge neither; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add rows only for new modules; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports has no leading underscore. One or two import lines added to an already-oversized file are fine; anything more is reported, not squeezed. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour. No background job left running when you finish.

## signal report

Each commit hash; each command's exit code and last line; the test files run; the registry rows.

## close

Closed 2026-12-11. substrate `52a57d81` and a comment fix; substrate-ui `e79bf0ce`. `Tool`, `ToolContext` and `ToolCancelled` move to `agents/tools/tool.py`; 29 importers and `substrate_boundary.py` follow; the argument Structs stay with their bodies in `tools/tools.py` until A6. The moved comments now name no program concept and say where the schema helpers live. 726 tests in the 24 importing files pass; `mypy --strict`, three import contracts, ruff and the boundary contract pass. Baselines: one import line each in `delegate.py`, `substrate_tools.py` and `test_tool_loop_topology.py`, all split later by the plan; `args_type`'s held name moves to `tool.py`.
