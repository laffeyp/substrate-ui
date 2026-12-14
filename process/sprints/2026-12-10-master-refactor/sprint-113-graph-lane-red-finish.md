---
id: 113
card: test harness 2a T2A-11, finished
status: closed
pass_kind: functional
---

# Sprint 113 — finish T2A-11: the resumed-session graph gate, red before B9, without hanging

## scope

Sprint 98's builder left three uncommitted edits in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-graph-lane-red` (branch `card/graph-lane-red`): `harness/shakeout/graph_model_lane_on_resume.ts` (header and assertions rewritten to B9's record shape: three `RunStarted`, each later one after a `RunFinalised` and naming the run before in `previous_run_id`), `harness/gate_index.ts` (`knownFailing` gains `{ gate: "graph_model_lane_on_resume", expiry: "building blocks B9" }`) and `eslint-suppressions.json` (one `max-len` count down). Read sprint 98's card (`sprint-098-graph-lane-red-before-b9.md`) for the full requirement.

An earlier run of the rewritten gate printed `graph_model_lane_on_resume: FAIL — the record holds 1 RunStarted; B9 writes 3 ...` and exited 1. Two later runs, after the builder's last edits, ran for 25 and 85 minutes without ending. Find why from the code (the last edits shortened error strings and split a line; read the diff against `modular-refactor`), fix it so the gate ends, and make it fail today by its own assertion, not by a throw or a hang. Rebase the branch on `origin/modular-refactor` first (B1 to B14 and more have merged since).

## the tests to run

1. `npx tsx harness/shakeout/graph_model_lane_on_resume.ts` exits 1 within 5 minutes and names the missing `RunStarted`. Run it with `perl -e 'alarm 600; exec @ARGV'` in front so a hang cannot stall you.
2. `npx tsx harness/run_gates.ts --names graph_model_lane_on_resume` reports it known failing and exits 0 (same alarm).
3. `python3 scripts/check_gate_index.py`; `npm run lint`.

## the rules

- Write no new comments beyond the header. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution. Push the branch; do not merge. Stop within an hour.

## signal report

The commit hash; each command's exit code and last line; what made it hang.

## close

Closed 2026-12-11. Commit `d28a328f` (with sprint 98's edits): `graph_model_lane_on_resume.ts` asserts B9's record (three `RunStarted`, each later one after a `RunFinalised` and naming the run before) and is in `knownFailing` with expiry B9. It fails today in about 3 seconds by its own assertion: "the record holds 1 RunStarted; B9 writes 3". The hang was the teardown: `app.close()` never returns when Electron opens no window, so the close now races a 15-second limit and then kills the process. The gate runner reports it known failing and exits 0; the gate index and lint pass. Checks pass on the merged tree.
