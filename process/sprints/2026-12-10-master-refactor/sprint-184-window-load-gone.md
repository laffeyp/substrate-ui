---
id: 184
card: test harness 2c T2c.3, T2c.5
status: closed
pass_kind: functional
---

# Sprint 184 — every gate imports the library directly, one relay serves the planted hang, and window_load.ts is deleted

## scope

Cards test harness 2c T2c.3, T2c.5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2c.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

T2c.5 first if its row allows, so `plantHang` is gone before the importers move. `window_load.ts` re-exports names from `harness/library/` (sprint 174): `focusPane` there is the library's `clickPane`, and `until` is `pollUntil`, so each importer takes the real name. Move `chromiumConnections`, `quit` and `fileServiceRecords` to the homes the row names. Afterwards `harness/shakeout/lib/` does not exist. The drawn editor readers `treeRows` and `codeText` in four gates differ from `editor_reading.ts` (sprint 174's report): leave them. Another builder is editing `four_windows_load.ts`, `fanout_and_polls.ts`, `controls_load.ts`, `editor_keys.ts` and `editor_meta_pane.ts`: in those change import lines and renamed calls only.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-window-load-gone -b card/window-load-gone modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/window-load-gone.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/window-load-gone/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. T2c.5 (`d1c4f172` red, `17c7c319` fix): `plantHang` is deleted and its eleven gates call `watchDaemon`, so they always run behind the relay. T2c.3 (`9b4978ef`): 64 importers call the library and `harness/shakeout/lib/` is gone. On the merged tree: 402 unit specs, the library specs, `connection_budget`, `four_windows_load`, `close_and_cancel`, `editor_search`, `write_rate` and the golden master pass, and `LOAD_PLANT_HANG=1` still fails `connection_budget`.
