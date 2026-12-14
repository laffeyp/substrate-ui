---
id: 187
card: test harness 1 T20
status: closed
pass_kind: functional
---

# Sprint 187 — each of the three polls has at most one read in flight

## scope

Cards test harness 1 T20 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

T20's first bullet only, the in-flight guard; the review's answer (`review/DISPOSITION-2026-12-10-master-refactor-full-harness.md`, T20 rows) asks the controller for it. The code is `web/controller/run_record/run_listing.ts`: `refreshTasks`, `refreshRuns`, `refreshChildren`. The failing spec lands first, in its own commit: two calls while the first read is unanswered send one request. A call that arrives during a read must not be lost: when that read ends, one more read runs, because the caller asked after the first request left. `refreshChildren(since)` keeps the earliest `since` asked for. A new session while a read is in flight reads the new session at once and drops the old answer, as today. `stopTask` still resolves after a read that began after the stop. Change no period, no signal and no other method. Gates: `npm run test:unit`, `fanout_and_polls` at its default stage, `delegate_pane`, `tasks_gate`, and the golden master after a build.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-one-poll-in-flight -b card/one-poll-in-flight modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/one-poll-in-flight.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/one-poll-in-flight/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. T20, the in-flight guard: `refreshTasks`, `refreshRuns` and `refreshChildren` each have at most one read in flight, and a call made during a read gets one more read when it ends (spec `97be333a` red first, fix `da0292b4`). 402 unit specs, `tasks_gate`, `delegate_pane` and `fanout_and_polls` pass. T20 is closed: the Studio page and Assays page findings are in the close of sprint 182 and are product work, pinned by `controls_load`; the `EDITOR_INSPECTOR_SWAPPED` words wait for the vocabulary rename. Checks pass on the merged tree; golden master passes with its records unchanged.
