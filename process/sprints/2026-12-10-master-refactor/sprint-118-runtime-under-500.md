---
id: 118
card: runtime.py under 500 lines (B11 finished)
status: closed
pass_kind: functional
---

# Sprint 118 — runtime.py under 500 lines (B11 finished)

## scope

Building blocks B11's row says the card does not close until `check_file_size.py` passes on `kernel/runtime.py`; it is 538 lines at 100 columns after sprint 100. Find the next piece of `Runtime` that hides a decision of its own and writes its own state (read the file in full first) and move it to its own module, so `runtime.py` is under 500 lines. A move, verbatim; callers follow. Needs sprint 116 (B9) merged, because B9 rewrites parts of `runtime.py`.

## the tests to run

`uv run substrate conformance --no-perf`; every test file that imports `substrate.kernel.runtime` or the new module, directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; report `runtime.py`'s 100-column line count from `python3 /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/scripts/check_file_size.py` run after the merge, by the supervisor.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` (or `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` where the card is substrate-ui's): `git worktree add ../card-runtime-under-500 -b card/runtime-under-500 modular-refactor`; `uv sync --extra dev` for substrate; symlink `node_modules` to `../substrate-ui/node_modules` for substrate-ui. Push; do not merge; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution. Full-word names; a name another module imports has no leading underscore. Edit the home-registry rows in place. Stop within an hour.

## signal report

Each commit hash; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11. Commit `2fddce28`: how a run ends moves to `RunTerminator` in `kernel/run_terminator.py`; `runtime.py` falls to 476 lines and leaves the size baseline. Conformance, 490 kernel, conformance and record tests, `mypy --strict` and three import contracts pass.
