---
id: 119
card: bus.py under 500 lines; dead input code deleted
status: closed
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

## close

Closed 2026-12-11. Commit `2f711283` with a rename follow-up: `kernel/payload_resolution.py` holds `Emission`, `Lifecycle`, `resolve_pending` and `offload_payload` (how a message off the inbox becomes a frame; writes only the blob store), out of `bus.py`, which falls from 504 to 394 lines and leaves the size baseline; `_resolved_input_fields`, which had no caller, is deleted. Conformance checks 1, 2, 8, 14, 17 pass; kernel and conformance tests pass; `mypy --strict`, three import contracts and the size, name and private-import checks pass.
