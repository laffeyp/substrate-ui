---
id: 119
card: bus.py under 500 lines; dead input code deleted
status: pending
pass_kind: functional
---

# Sprint 119 — bus.py under 500 lines; dead input code deleted

## scope

`kernel/bus.py` is 504 lines after B5 (sprint 101). Move the next piece that hides its own decision to its own module, so `bus.py` is under 500. Delete `_resolved_input_fields` in `kernel/producer_input.py`: it has no caller (ruling 23: code with no use is deleted).

## the tests to run

`uv run substrate conformance --no-perf`, checks 1, 2, 8, 14 and 17; `uv run pytest tests/kernel -q`; `uv run mypy --strict src/substrate`; `uv run lint-imports`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` (or `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` where the card is substrate-ui's): `git worktree add ../card-bus-under-500 -b card/bus-under-500 modular-refactor`; `uv sync --extra dev` for substrate; symlink `node_modules` to `../substrate-ui/node_modules` for substrate-ui. Push; do not merge; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution. Full-word names; a name another module imports has no leading underscore. Edit the home-registry rows in place. Stop within an hour.

## signal report

Each commit hash; each command's exit code and last line; the registry rows.
