---
id: 182
card: controller 22; test harness 1 T20; 2a T2A-12
status: closed
pass_kind: functional
---

# Sprint 182 — the four-windows stall is measured at 4 x 3, and each product defect the read found has a gate that shows it

## scope

Cards controller 22; test harness 1 T20; 2a T2A-12 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-controller.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

T20's row is in `...-test-harness-part-1.md`, T2A-12's in `-2a.md`. Card 22 first: run `WINDOWS=4 PANES=3 npm run gate:windows` alone on the machine and report every number; if it passes, the gate enters `gates:electron` as the row says; if it fails, it goes in `known_failing` with its owner and the cause read from the code. T20: controller 8 is built (sprint 159), so test first whether the `FANOUT_STAGE=7` verdict still fails; a gate that passes today gets no `known_failing` entry. Every entry names the card that fixes it, and a defect with no such card is named in the report, not given an invented one. Fix no product code. Another builder is splitting `harness/shakeout/lib/window_load.ts` and editing its importers: change no import lines from that file.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-red-gates-and-four-windows -b card/red-gates-and-four-windows modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/red-gates-and-four-windows.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/red-gates-and-four-windows/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. Controller 22: `four_windows_load` passes at 4 windows x 3 panes in both turn modes (exit 0, slowest answered request 84 ms, load average 15 to 19), and both modes are in the `electron` set; the header now says so (`e8765afb`). 2a T2A-12: the pool defect is gone with it, and the gates that pin `NAVIGATION_BLOCKED` and `data-lang-*` pass. T20 stays open: `refreshTasks`, `refreshRuns` and `refreshChildren` have no guard against a second read in flight, and sprint 187 adds it. `FANOUT_STAGE=7` fails on any poll at all, so no card turns it green and it is in no set. `/api/validate` and `/api/build` have no route in the daemon, so the Studio page refuses every topology; `loadAssays` and `loadAssayReport` have no caller in the window. `controls_load` pins both as they are. Checks pass on the merged tree.
