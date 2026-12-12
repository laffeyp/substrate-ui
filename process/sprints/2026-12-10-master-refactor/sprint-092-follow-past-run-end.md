---
id: 92
card: building blocks B8
status: pending
pass_kind: functional
---

# Sprint 92 — building blocks B8

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B8. Defect: following a record ends at the first `RunFinalised`.** Rewrite of `kernel/log/live.py:109-119` and `cli/tail.py:69-75`. `follow()` takes `until: Callable[[dict], bool] | None` and never stops on a kind by default; `LiveRecord` reports `runs_seen` and the last frame's kind. Nothing in a record says no further run will start: a per-run record has no lock (`kernel/log/locking.py:7-8`; `runtime.py:255` locks only when persistent), so the end of following is the caller's decision. `substrate tail --follow` stops on Ctrl-C, or with `--until-finalised` at the next `RunFinalised`. Spec: kernel RUN-BOUNDARY as ruling 6 restates it (`RunFinalised` ends a run); vocabulary RUN-BOUNDARY; first synthesis defect 2, in part: this card fixes `follow()` and `substrate tail`. The daemon's by-path stream does not call `follow()`; it loops over `read_new()` and breaks on `RUN_FINALISED` itself (`daemon/sessions/routes_events.py:53-67`), and daemon DM19 fixes that. Gate: a new test writes two runs to one record and a follower started before the first receives every frame of both; `tests/kernel/test_attach.py` and `tests/record/test_blob_claim_check_095.py`, the two tests that call `follow` (no `test_live*.py` exists); `tests/cli/test_cli.py` for `tail`.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-follow-past-run-end -b card/follow-past-run-end modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-follow-past-run-end`. Run `uv sync --extra dev` there once. Commit on `card/follow-past-run-end` and push it (`git push -u origin card/follow-past-run-end`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

uv run pytest tests/kernel/test_record_runs.py tests/kernel/test_attach.py tests/record/test_blob_claim_check_095.py tests/cli/test_cli.py -q. Then these checks from the plan's section 3, run from the worktree on the files this card writes or creates only (other files fail some of them until their own cards land):

**C12. A record of several runs is followed and read whole (B8, B9):**

```sh
uv run pytest tests/kernel/test_record_runs.py -q
```

The C11 greps read the files git tracks (`git ls-files`), not the working tree, so build output that git ignores (`dist-electron/`, `build/`, `runs/`, `node_modules/`) cannot fail them (review finding HW-5). Files a card creates are tracked once the card stages them, which it does before running its checks.



## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.
