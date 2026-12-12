---
id: 123
card: a session record's status gets its own module
status: withdrawn
pass_kind: functional
---

# Sprint 123 — a session record's status leaves registry.py

## scope

`substrate/src/substrate/session/registry.py` (2,226 lines after B9) holds two functions that read what state a session's record is in and write nothing: `_record_state` (empty, has envelopes, or torn; near line 1677) and `_scan_record_status` (parked, interrupted or ended; near line 2021), with the private helpers only they use. They hide one decision, a record's status, so they go to a new module `substrate/src/substrate/session/record_status.py` as public names `record_state` and `scan_record_status`. B9's guard in `SessionRegistry.append_event` (an edit to a record whose last frame is `RunFinalised` raises `RecordNotAtRestError`) reads the same status: make it a public `record_ended(record_root) -> bool` in the same module and call it from `append_event`. A move, verbatim apart from the names; every caller follows in the same commit. substrate-ui's `substrate_boundary.py` imports `_record_state` and `_scan_record_status` from `substrate.session.registry` today; in a substrate-ui branch, import the public names from `substrate.session.record_status`, and remove the two entries from `scripts/baselines/private_imports.json` if they are listed there.

This takes the size of `registry.py` below its baseline of 2,219 without trimming.

## where to work

substrate: from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` (local `modular-refactor`, which holds B9 and sprint 118 unpushed): `git worktree add ../card-session-record-status -b card/session-record-status modular-refactor`; `uv sync --extra dev`. substrate-ui: `card/session-record-status-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` local `modular-refactor`, `node_modules` symlinked, commit with `PYTHONPATH` set to the substrate branch's `src`. Do not push; commit locally and leave both branches for the supervisor. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution. Stop within an hour.

## the tests to run

Every test file that imports `substrate.session.registry` or the new module, directly (`git grep -lE "(from|import) substrate\.session\.(registry|record_status)" tests/`); `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui: `uv run --project ../card-session-record-status python -c "import substrate_boundary"` and its pre-commit hooks.

## the home registry

Add a row for `session/record_status.py` to substrate's `process/WORKING_AGREEMENT.md` (a session record's status; hides how a record's last frame and tail map to empty, torn, parked, interrupted or ended; writes no state).

## signal report

Both commit hashes; each command's exit code and last line; `registry.py`'s 100-column line count by the `check_file_size.py` formula.

## close

Withdrawn 2026-12-11. The card chose its piece by line count and would have built orchestration code (a session record's status) in substrate; the session registry belongs to orchestration and is split in stage 5 (direction review 3, finding 3). No commit of it merged.
