---
id: 73
card: organize harness/shakeout/close_and_cancel.ts
status: closed
pass_kind: functional
---

# Sprint 73 — `harness/shakeout/close_and_cancel.ts` holds only its own job

## scope

`harness/shakeout/close_and_cancel.ts` is over the size check. That means it does more than one job: it holds pieces that belong elsewhere. Find each piece that is not this file's own job and put it where it belongs: a helper the gates share goes to (or already is in) `harness/library/`, where T4 put the shared helpers; a fixture builder goes with the fixtures; a set of steps another gate also runs goes to a module both call. The file keeps only what this gate (or measurement) itself does. What its rows in `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`, `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2a.md`, `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2b.md` say about this file governs where each piece goes. The file ends under the size check because it is organized, not because anything is trimmed: no blank line, comment or line break is removed or merged to fit, and nothing is moved to another file merely to lower its count.

Start by restoring this one file's true size: apply only the restore commit's change to it, `git diff ef7dc832~1 ef7dc832 -- harness/shakeout/close_and_cancel.ts | git apply`. Do not take the whole file from that branch (it predates T4) and take nothing else from it; each of the other files has its own card.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-organize-close-and-cancel -b card/organize-close-and-cancel modular-refactor`, and work there. Run `npm ci` and `npm run build` once. Commit and push the branch. Do not merge. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

This file's own gate: `npm run gate:close-cancel` (or the gate file run alone). If you move a piece another gate also uses, that gate too, alone. Run no measurement other than this card's own file, and no other gate.

## the rules

- Write no new comments; moved code keeps comments that state what it does.
- A baseline never rises. Stop within an hour; if not done, report what is left.

## artifact contract

`harness/shakeout/close_and_cancel.ts` is under the size check with its baseline entry removed; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0; the gate above passes.

## signal report

In your final message: each commit's hash, what moved where and why it belongs there, each command's exit code.

## close

Closed 2026-12-11. Commit `0c9513a8` (sprint 73, rebased by sprint 86): the gate keeps its run, verdicts, sweep and plant launch; the held-request rig and the pane and window parts are modules in `harness/gates/hosts/`; the written-trace reader joined `library/trace_reading.ts`; record sizing is the one `library/language_record_sizing.ts`, which gained `languageMs`, `largeSession` and `smallSession`; the plant uses the one planted host. 903 to 360 lines; the gate passes at 4 and 5 panes; the abort plant fails by detection; `gate:language-load` passes. Checks pass on the merged tree.
