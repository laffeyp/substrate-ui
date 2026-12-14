---
id: 84
card: organize harness/measurements/connection_baselines.ts
status: closed
pass_kind: functional
---

# Sprint 84 — `harness/measurements/connection_baselines.ts` holds only its own job

## scope

`harness/measurements/connection_baselines.ts` is over the size check. That means it does more than one job: it holds pieces that belong elsewhere. Find each piece that is not this file's own job and put it where it belongs: a helper the gates share goes to (or already is in) `harness/library/`, where T4 put the shared helpers; a fixture builder goes with the fixtures; a set of steps another gate also runs goes to a module both call. The file keeps only what this gate (or measurement) itself does. What its rows in `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` say about this file governs where each piece goes. The file ends under the size check because it is organized, not because anything is trimmed: no blank line, comment or line break is removed or merged to fit, and nothing is moved to another file merely to lower its count.

Start by taking this one file with its true size from branch `fix/restore-blank-lines`: `git checkout fix/restore-blank-lines -- harness/measurements/connection_baselines.ts`. Take no other file from that branch; each of the other eleven files has its own card.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-organize-connection-baselines -b card/organize-connection-baselines modular-refactor`, and work there. Run `npm ci` and `npm run build` once. Commit and push the branch. Do not merge. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

This file's own gate: none: it is a measurement; `npx tsc -p harness --noEmit` proves it compiles. If you move a piece another gate also uses, that gate too, alone. Run no measurement other than this card's own file, and no other gate.

## the rules

- Write no new comments; moved code keeps comments that state what it does.
- A baseline never rises. Stop within an hour; if not done, report what is left.

## artifact contract

`harness/measurements/connection_baselines.ts` is under the size check with its baseline entry removed; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0; the gate above passes.

## signal report

In your final message: each commit's hash, what moved where and why it belongs there, each command's exit code.

## close

Closed 2026-12-11. Commit `4bc54dba`: the measurement keeps its driver and reports; the quit run and the long-record open are files of their own, as the plan's rows say; the record build is `harness/library/long_record_build.ts`; its local `median` and `p90`, copies of `library/statistics.ts`, are gone. Suppression totals unchanged (178); its size entry is removed. Checks pass on the merged tree.
