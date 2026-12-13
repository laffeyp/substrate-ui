---
id: 185
card: window-editor M2
status: closed
pass_kind: functional
---

# Sprint 185 — the pure Views sit in web/views, and the edit-call shapes in web/workspace/file_changes.ts

## scope

Cards window-editor M2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

`web/surface/` is in place (sprint 173). Types first, as the row says. Another builder moves `web/app/editor/cm/` to `web/editor/codemirror/` at the same time (sprint 186): in `cm/change_marks.ts` change only the lines this card needs and do not move the file. A spec moves with its module, to a `__tests__` folder beside it, and the `test:unit`, coverage, Stryker and knip globs follow. Every moved module gets its registry row in the same commit. Screenshots: capture before and after from one worktree path. Run `golden_master.ts --compare` after a build. If the controller index lacks a type a moved View needs, add the type export there and nothing else, and report it.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-views-pure -b card/views-pure modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/views-pure.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/views-pure/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. M2: the pure Views are in `web/views/`, the edit-call shapes in `web/workspace/file_changes.ts`; `timeline.ts` (from M3) and `language_keys.ts` came with them. Flat-cost runs over 37,606 envelopes match before and after once the run order is swapped. Screenshots 28 of 28 the same. On the merged tree: 402 unit specs, line coverage 41.25%, the golden master, `language_lens_bars`, `editor_meta_pane` and `editor_folds` pass.
