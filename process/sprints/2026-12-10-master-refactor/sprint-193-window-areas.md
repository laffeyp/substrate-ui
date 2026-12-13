---
id: 193
card: window-editor M7
status: closed
pass_kind: functional
---

# Sprint 193 — the window's areas sit in web/window, and web/reveal is empty

## scope

Cards window-editor M7 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Types and state first, then the components. No comment anywhere but one description at the top of a file; the commit hook removes the rest. `web/app/` ends with `App.tsx` and the five copy stores the row names. Another builder changes the lines that call the controller at the same time (sprint 192, `window.__vm...` and `controller.<method>`): move files, change import lines and the names the row gives, nothing else. A spec moves with its module; the globs in `package.json`, `.nycrc.json`'s reach, Stryker and knip follow. `harness/` files that import a moved module follow. Every moved module gets its registry row in the same commit. Screenshots: the standard capture now has 22 screens, eight of them the editor; compare before and after from one worktree path, all 44 pictures. Gates, each alone: `cold_boot` through `npm run electron:smoke`, `pane_grid`, `pane_signals`, `records_keys`, `records_workspace_box`, `studio_page`, `page_signals`, `dialogs`, `view_signals`, `one_top_bar`, `workspace_card`, `ws_input_caret`; then `SHAKEOUT_RUNS=1 npm run shakeout`, whose one known defect is the `cursor-agent` login. `golden_master.ts --compare` after a build. Run `npm install` first if `node_modules/.bin/nyc` is missing.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-window-areas -b card/window-areas modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/window-areas.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/window-areas/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit:coverage` (the specs and the coverage floor GitHub enforces; add specs if it falls under, never lower it); `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. M7 `21501ff1`: the areas of the window, their state and the boot script are in `web/window/`; `web/reveal/` is gone. Apart from imports one code line changed, `PanePicker` to `RunInitialsForm`. `web/app/` holds `App.tsx`, the five copy stores, and the files W2, E1 and E2 rewrite. `dialog_state.ts` is so named because `dialogs.ts` and `Dialogs.tsx` are one name on this disk. The 20 imports from `App.tsx` into `web/window` are recorded until W8 replaces it. Screenshots 44 of 44 the same; twelve gates pass. Checks pass on the merged tree; golden master passes with its records unchanged.
