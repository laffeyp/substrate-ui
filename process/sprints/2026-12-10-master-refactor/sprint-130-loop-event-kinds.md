---
id: 130
card: agent library A2
status: closed
pass_kind: functional
---

# Sprint 130 — agent library A2

## scope

The plan's row, verbatim:

> **A2. Fields: the loop's Event kinds.** `ToolCall`, `ToolResult`, `FinalAnswer`, `ToolProgress`, `ToolCallOrigin`, `INJECTED_EVENT_KINDS`, `FINAL_ANSWER`/`TOOL_CALL`/`TOOL_RESULT` to `tool_loop/events.py`. Move, no field change: records carry these by class name. Gates: `test_tool_loop_topology.py`, replay of the committed calculator record, `substrate-ui/scripts/gen_kinds.py` output unchanged.

This card does that and nothing else. Stage 3 has merged (the kernel split and closed, `record_views/`, `agents/model_call.py`, the public API in `substrate/__init__.py`); line numbers in the row date from before it, so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

The gates the row names, and the test files of the code this card changes: the ones that import a changed module directly. Name them in the signal report. Run no other test. Never run the full suite or every gate; that happens once, at the stage's end. Also `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-loop-event-kinds -b card/loop-event-kinds modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`), make `card/loop-event-kinds-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Write logs and lists to `/private/tmp/claude-501/s/562307510800/scratchpad/loop-event-kinds/`, a folder of this card's own. Push both; merge neither; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add rows only for new modules; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports has no leading underscore. One or two import lines added to an already-oversized file are fine; anything more is reported, not squeezed. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour. No background job left running when you finish.

## signal report

Each commit hash; each command's exit code and last line; the test files run; the registry rows.

## close

Closed 2026-12-11. substrate `808f8041`, substrate-ui `84604cf3`: the loop's event kinds (`ToolCall`, `ToolResult`, `FinalAnswer`, `ToolProgress`, `ToolCallOrigin`, `INJECTED_EVENT_KINDS` and the three kind names) move to `agents/tool_loop/events.py` with no field changed and no re-export; every importer follows; the committed calculator record replays with zero divergences. `tool_loop/__init__.py` shrinks to 637. `ToolCall.args`, a recorded field, keeps its name and its held count. 197 tests in the importing files pass; `mypy --strict`, three import contracts, ruff, `gen_kinds.py --check` and the size, name and private-import checks pass on the merged pair.
