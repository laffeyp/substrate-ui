---
id: 178
card: test harness 1 T25; 2c T2c.1; 2d D1; 2f F1, F4
status: closed
pass_kind: functional
---

# Sprint 178 — the wave plan, two sets of report-mode checks, and the window host test under 500 lines

## scope

Cards test harness 1 T25; 2c T2c.1; 2d D1; 2f F1, F4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

T2c.1's row is in `...-test-harness-part-2c.md`, 2d D1's in `-2d.md`, F1's and F4's in `-2f.md`. Every stage 1 to 4 card but those in `breakdown/OPEN-2026-12-12-master-refactor.txt` is built, so a check in report mode prints today's counts, which differ from the ones written on 2026-12-10: report both. T25's `plan_waves.py` reads the four card lists with their CHANGES rows as `build_breakdown.py` does, and its exit code 1 on a non-path entry in another plan's row is the expected result, not a failure to fix. Other builders are splitting `harness/shakeout/lib/window_load.ts`, moving the flows out of `harness/shakeout/`, and fixing nine gates named in sprint 176: leave those files alone.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-harness-checks-and-records -b card/harness-checks-and-records modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/harness-checks-and-records.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/harness-checks-and-records/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. T25 `plan_waves.py`; T2c.1 and 2d D1 counts in `check_shape.py`; F1 `committed_records.ts`, `installRecords` once; F4 the window host test in three files and a shared rig. On the merged tree: types, lint, cycles, build, 384 unit specs, 41 window host checks and the golden master pass. `plan_waves.py harness` exited 1 on a sentence in the T2c.3 row, corrected here.
