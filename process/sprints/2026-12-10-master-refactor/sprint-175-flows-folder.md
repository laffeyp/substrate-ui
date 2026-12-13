---
id: 175
card: test harness 1 T6, then test harness 2b H2b-4
status: closed
pass_kind: functional
---

# Sprint 175 — the flows and their runner move to harness/flows

## scope

Cards test harness 1 T6, then test harness 2b H2b-4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

H2b-4's row is in `PLAN-2026-12-10-master-refactor-test-harness-part-2b.md`. `harness/shakeout/lib/window_load.ts` is being split by another builder: leave that one file in place, and delete nothing else in `lib/` that it still needs. Check with `SHAKEOUT_RUNS=1 npm run shakeout`; `cli_discovery` reports one known defect, `cursor-agent` not logged in on this machine.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-flows-folder -b card/flows-folder modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/flows-folder.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/flows-folder/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. T6: the nine flows are in `harness/flows/` (`d9084260`), two renamed in full words; their list stays in `run.ts` until 2d D7. H2b-4: the runner parts follow (`d8930d7d`), `shakeoutOutDir` to `library/run_folder.ts`; `shakeout/lib/` holds `window_load.ts` alone until 2c T2c.3 deletes it. Registry `36f1a76d`. `npm run shakeout` gives the same 10 flows and 29 tags as before, and fails as before on `cursor-agent`, which is not logged in on this machine. Checks pass on the merged tree; golden master passes with its records unchanged.
