---
id: 98
card: test harness 2a T2A-11
status: closed
pass_kind: functional
---

# Sprint 98 — test harness 2a T2A-11: the resumed-session graph gate, red before B9

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2a.md`):

> **T2A-11. The resumed-session graph under ruling 6 (rewrite).** `graph_model_lane_on_resume.ts` builds a record by turn, end, turn, end, reload, turn (lines 43-56) and asserts a model lane on every row after the first `SessionEnded` and three side-graph segments (69-84). Under ruling 6 each turn on an ended session starts a new run with `RunStarted.previous_run_id`; the claim stands, but what marks a stretch's end in the record changes with B9. The rewrite names the event that closes a stretch under B9 and keeps three segments. It lands in stage 3 before B9, red on today's record, at `harness/shakeout/graph_model_lane_on_resume.ts`, entered in `known_failing` with expiry card building blocks B9; B9 needs this card and its commit removes the entry. Needs part 1 T21. Spec: B9's record shape. Gate: this gate red and reported before B9, green after.

The record shape B9 writes is in the building-blocks plan's B9 row: a turn on a record whose last frame is `RunFinalised` appends `RunStarted` with a new `run_id` and `previous_run_id` naming the run before, then the event. The rewritten gate asserts that shape and the three side-graph segments. It fails today because today's record has no second `RunStarted`; it must fail by its own assertion naming that, not by a throw.

This is the one use of `knownFailing` the plan allows (master ruling 22): add `{ gate: "graph_model_lane_on_resume", expiry: "building blocks B9" }` to `knownFailing` in `harness/gate_index.ts`. B9's commit removes it.

## where to work

In `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-graph-lane-red -b card/graph-lane-red modular-refactor`, work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-graph-lane-red`. `npm ci`, `npm run build`. Push the branch; do not merge. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

1. `npx tsx harness/shakeout/graph_model_lane_on_resume.ts` exits non-zero, and its output names the missing second `RunStarted`. Report the line.
2. `npx tsx harness/run_gates.ts --names graph_model_lane_on_resume` reports it as known failing and exits 0.
3. `python3 scripts/check_gate_index.py`, `npm run lint`.

Nothing else.

## the rules

- Write no new comments; the header states what the gate checks, rewritten to B9's behaviour.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.

## close

Closed 2026-12-11 through sprint 113.
