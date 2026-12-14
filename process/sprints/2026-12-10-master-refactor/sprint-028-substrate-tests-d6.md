---
id: 28
card: substrate tests 2-D6
status: closed
pass_kind: functional
---

# Sprint 028 — A sandbox helper that never patches

## scope

In `tests/support/_sandbox.py` (about 298-320), a helper calls `importlib.import_module("substrate_ui.server")`, a module that does not exist, so its `except ModuleNotFoundError` always runs, and no test calls it. Delete that helper and any import only it used. The rest of `_sandbox.py` stays: four `test_realmodel_tool_*.py` files use it.

This is card 2-D6 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/support/_sandbox.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-d6 -b card/d6 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-d6` only. Run `uv sync --extra dev` there once before testing. Commit on `card/d6` and push it (`git push -u origin card/d6`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/support/_sandbox.py -q` and the four users named below. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`grep -rn substrate_ui.server tests` prints nothing, and the four users pass: `tests/topologies/tool_loop/test_realmodel_tool_{read,network,write,exec}.py`.

## signal report

In your final message: each commit's hash, and each test command's exit code and pass count.

## close

Closed 2026-12-10. Commit `43672511`: `monkeypatch_sessions_base` deleted with its `__all__` entry and docstring paragraph; the four users pass (10).
