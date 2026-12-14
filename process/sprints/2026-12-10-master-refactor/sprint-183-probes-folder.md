---
id: 183
card: test harness 2d D6, D15
status: closed
pass_kind: functional
---

# Sprint 183 — the three diagnosis probes sit in harness/probes, and none copies a person's whole state

## scope

Cards test harness 2d D6, D15 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2d.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

D15: `choose_folder_live` copies `sessions/` and the roster files by name and nothing else. Running it reads the real `~/.substrate`; it must write nothing there: list that folder's file names and change times before and after, and report that they are equal.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-probes-folder -b card/probes-folder modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/probes-folder.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/probes-folder/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. D6 (`296770aa`, `6fa270db`): the three probes are in `harness/probes/`. D15 (`c75390cd`, `259b18ac`, `1b986d8f`): `choose_folder_live` copies `sessions/` and `recent-workspaces.json` by name, rewrites every path under the source in the copied JSON files, and starts only when `PROBE_STATE_SOURCE` names a folder. The row was wrong that the probe wrote nothing back: each copied manifest held an absolute `record_root`, and one run on 2026-12-12 at 17:00 appended six quit events to each of two real records in `~/.substrate`. On a made-up state folder the old code changed the source and the new code left its 54 entries identical. Checks pass on the merged tree.
