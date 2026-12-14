---
id: 105
card: test harness 2d D12
status: closed
pass_kind: functional
---

# Sprint 105 — test harness 2d D12, red before B9

## scope

The plan's row, verbatim:

> **D12. `session_prompt_once_across_restart` under ruling 6.** The gate requires one `substrate.RunStarted` on the record after a quit and reopen (line 94). A quit ends the session with a `RunFinalised` (`resume_after_two_ends.ts:5-8`: "a session ended twice (two app restarts) ... Each end writes a RunFinalised"). Under ruling 6 the turn "two" on that finalised record starts a new run with `previous_run_id`, so the record holds two `RunStarted` and the gate turns red for correct behaviour. Fix: assert one `RunStarted` per run, the second naming the first in `previous_run_id`, and keep the fragment assertions (95-101) unchanged. The rewrite lands in stage 3 before building blocks B9, at `harness/shakeout/session_prompt_once_across_restart.ts`, red on today's one-run record, entered in `known_failing` with expiry card B9. B9 needs this card and is the failing gate's fix; B9's commit removes the entry. Needs part 1 T21. Gate: the gate red and reported before B9, green after (two runs, linked).

The gate must fail today by its own assertion (one `RunStarted` where it now requires two, linked), not by a throw. Add `{ gate: "session_prompt_once_across_restart", expiry: "building blocks B9" }` to `knownFailing` in `harness/gate_index.ts`, the one use ruling 22 allows. Needs sprint 98 merged (it writes `knownFailing` too).

## where to work

In `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-session-prompt-red -b card/session-prompt-red modular-refactor`; work there; `npm ci`, `npm run build`. Push the branch; do not merge. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

1. `npx tsx harness/shakeout/session_prompt_once_across_restart.ts` exits non-zero and names the missing second `RunStarted`. Report the line.
2. `npx tsx harness/run_gates.ts --names session_prompt_once_across_restart` reports it known failing and exits 0.
3. `python3 scripts/check_gate_index.py`; `npm run lint`.

## the rules

- The header states what the gate checks under B9; write no other comments. Stop within an hour.

## signal report

The commit hash; each command's exit code and last line.

## close

Closed 2026-12-11. Commit `16c26202`: `session_prompt_once_across_restart.ts` asserts two `RunStarted`, the second naming the first in `previous_run_id`, with the fragment assertions unchanged; it is in `knownFailing` with expiry B9 and fails today by its own assertion ("1 RunStarted on the record; B9 writes 2"). Its teardown races each `app.close()` against 15 seconds, then kills the process. The gate runner reports it known failing; the gate index and lint pass. Checks pass on the merged tree.
