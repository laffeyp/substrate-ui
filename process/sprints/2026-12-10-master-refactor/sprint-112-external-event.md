---
id: 112
card: building blocks B10
status: closed
pass_kind: functional
---

# Sprint 112 — building blocks B10: ExternalEvent and its one check

## scope

The plan's row, verbatim (building-blocks plan, section 4):

> **B10. `ExternalEvent` and its one check.** New type plus a move, after B11 and B14 and before B9, so B9 changes one append path, not four (review BB-6). It changes no behaviour: `append_at_rest` on a finalised record still raises until B9. `kernel/external_event.py` holds `ExternalEvent(event, entry: Literal["resume", "inject", "at_rest"])`, its validation (not reserved, canonical) and `append_at_rest`. `Runtime.resume`, `_resume_bootstrap`, `inject_event` and `append_at_rest` each build one; four copies of the check become one. The frame on disk does not change. Spec: vocabulary v0.4 AT-REST APPEND. Gate: the existing `append_at_rest` and `inject_event` tests, and a new test that the three entry points write byte-identical frames for one event.

`kernel/external_event.py` already holds `append_at_rest` and `RecordNotAtRestError` (B11). Sprints 93 and 100 have merged; line numbers in the row date from before them, so find each copy of the check by reading `runtime.py`, `run_start.py` and `external_event.py`. Needs sprint 100 merged.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, after sprint 100 has merged: `git worktree add ../card-external-event -b card/external-event modular-refactor`; `uv sync --extra dev`. Push the branch; do not merge. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the tests to run

The new byte-identical test; every test file that imports `substrate.kernel.external_event`, `substrate.kernel.runtime` or `substrate.kernel.run_start` directly; `tests/kernel/test_append_at_rest_k340.py` and `tests/kernel/test_run_finalised_is_terminal.py`, whose xfails must stay xfailed; `uv run substrate conformance --no-perf`; `uv run mypy --strict src/substrate`; `uv run lint-imports`.

## the home registry

Edit the existing `external_event.py` row in `process/WORKING_AGREEMENT.md` to name `ExternalEvent`; do not add a second row.

## the rules

- No behaviour change; the frame on disk is unchanged. Full-word names. An import line or two on an oversized file is fine. Stop within an hour.

## signal report

The commit hash; each command's exit code and last line.

## close

Closed 2026-12-11. Commit `dbdf061b`: `kernel/external_event.py` holds `ExternalEvent(event, entry)` with its one check (reserved kind, then canonical form); `Runtime.resume`, `_resume_bootstrap`, `inject_event` and `append_at_rest` each build one, so four copies of the check are one. No behaviour change. New `tests/kernel/test_external_event.py`: one event through resume, inject and at-rest append writes byte-identical frames (seq, t and crc aside). 840 tests in the 150 importing files pass; the three B9 xfails stay; `mypy --strict`, three import contracts and the size, name and private-import checks pass.
