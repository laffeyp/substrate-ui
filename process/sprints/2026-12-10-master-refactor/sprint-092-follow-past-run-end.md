---
id: 92
card: building blocks B8
status: closed
pass_kind: functional
---

# Sprint 92 — building blocks B8

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B8. Defect: following a record ends at the first `RunFinalised`.** Rewrite of `kernel/log/live.py:109-119` and `cli/tail.py:69-75`. `follow()` takes `until: Callable[[dict], bool] | None` and never stops on a kind by default; `LiveRecord` reports `runs_seen` and the last frame's kind. Nothing in a record says no further run will start: a per-run record has no lock (`kernel/log/locking.py:7-8`; `runtime.py:255` locks only when persistent), so the end of following is the caller's decision. `substrate tail --follow` stops on Ctrl-C, or with `--until-finalised` at the next `RunFinalised`. Spec: kernel RUN-BOUNDARY as ruling 6 restates it (`RunFinalised` ends a run); vocabulary RUN-BOUNDARY; first synthesis defect 2, in part: this card fixes `follow()` and `substrate tail`. The daemon's by-path stream does not call `follow()`; it loops over `read_new()` and breaks on `RUN_FINALISED` itself (`daemon/sessions/routes_events.py:53-67`), and daemon DM19 fixes that. Gate: a new test writes two runs to one record and a follower started before the first receives every frame of both; `tests/kernel/test_attach.py` and `tests/record/test_blob_claim_check_095.py`, the two tests that call `follow` (no `test_live*.py` exists); `tests/cli/test_cli.py` for `tail`.

This card does that and nothing else. Its failing test lands first, in sprint 99, as `xfail(strict=True)` (master plan section 8: a defect's failing test lands before its fix); this card removes that marker, and the test then passes. It does not write the test anew. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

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



Also run every test file that imports a module this card changes or creates, directly (master plan section 9 item 5): find them with `git grep -lE "(from|import) substrate\.<module path>" tests/` for each module, and run them together with `uv run pytest <files> -q`. Report the list.

## observation contract

`substrate tail` changes for a person using it, so the card shows it (kit hard rule 9). On a record of two runs (the one sprint 99's test builds, written to a temporary folder): `uv run substrate tail --follow <record>` prints every frame of both runs and keeps running until interrupted; `uv run substrate tail --follow --until-finalised <record>` exits 0 after the first `RunFinalised`. Report the last two lines of each.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md`'s home registry when the card merges. A module that hides no decision of its own and writes no state is reported as such: under principle 3 it belongs in its caller, and the report says so instead of keeping it.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.

## close

Closed 2026-12-11. Commit `d4982089` with a rename follow-up (`env` and `ref` in `cli/tail.py` became `envelope` and `reference`). `follow(until=...)` in `kernel/log/live.py` never stops on a kind by default; `LiveRecord` reports `runs_seen` (the `RunFinalised` frames read) and `last_kind`; `substrate tail --follow` runs until Ctrl-C (exit 130), and `--until-finalised` stops at the next `RunFinalised` (exit 0). Sprint 99's test lost its xfail marker and passes. 31 tests pass. Observation on a 19-frame two-run record: `--follow` printed all 19 frames; `--until-finalised` stopped after seq 11. Registry: `kernel/log/live.py`, the follower of a growing record, hides how new frames are found (size polling, per-segment cursors, CRC-valid lines), writes no state on disk; `cli/tail.py`, the tail command, hides how its flags map onto the follower, writes only stdout. Checks pass on the merged tree.
