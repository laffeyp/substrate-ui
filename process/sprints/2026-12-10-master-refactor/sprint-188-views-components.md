---
id: 188
card: window-editor M3
status: closed
pass_kind: functional
---

# Sprint 188 — the meta, language, stream and side-graph views, their state and their markup sit in web/views

## scope

Cards window-editor M3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

`timeline.ts` and `language_keys.ts` moved with M2 (sprint 185). Other builders move the editor's components out of `web/app/editor/` (sprint 189) and rewrite parts of `web/controller/` (sprint 190) at the same time: touch neither folder beyond an import line. A `.tsx` moves with its styles and its spec; `web/surface/hover.css` stays. Every moved module gets its registry row in the same commit. Run `golden_master.ts --compare` after a build, and the gates that drive what moves: `view_signals`, `language_lens_bars`, `language_lens_turns`, `language_lens_views`, `side_graph_scroll`, `stream_follows_bottom`, `structure_lists_producers` and `editor_meta_pane`, each alone. Screenshots before and after from one worktree path.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-views-components -b card/views-components modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/views-components.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/views-components/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit:coverage` (the specs and the coverage floor GitHub enforces; add specs if it falls under, never lower it); `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. M3 (`7db56941`, `5f639030`, `71fd0627`, `3ac4ad38`): the views, their state and markup are in `web/views/`. Apart from imports and the component names the row gives, no code line changed. The stream View moved too, because the target table names it; the mixed case of `turn_state.spec` went to the session bar spec with its helpers. They read `web/app/state/shell` until W2. Screenshots 28 of 28 the same; ten gates and 402 unit specs pass. Checks pass on the merged tree; golden master passes with its records unchanged.
