---
id: 189
card: window-editor M6
status: closed
pass_kind: functional
---

# Sprint 189 — the editor's state is split by owner, and its components sit in web/editor

## scope

Cards window-editor M6 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Fields first, as the row says: one commit for the state split with every field kept and the `__substrateEditor` global unchanged, then the modules, then the components. Another builder moves the views' components to `web/views/` at the same time (sprint 188): change no file outside the editor beyond an import line. The save hook stays where the row leaves it. `editor-module-imports-component` and `editor-cm-module-imports-outside` follow the paths. Every moved or new module gets its registry row in the same commit. Run `golden_master.ts --compare` after a build, and `editor_undo`, `editor_search`, `editor_folds`, `editor_layout`, `editor_groups`, `editor_tree`, `editor_keys`, `editor_meta_pane`, `editor_save`, `editor_unsaved_per_pane`, `editor_focus_switches` and `editor_save_on_send`, each alone. Screenshots before and after from one worktree path.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-editor-state-split -b card/editor-state-split modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/editor-state-split.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/editor-state-split/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit:coverage` (the specs and the coverage floor GitHub enforces; add specs if it falls under, never lower it); `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. M6: the editor state is split by owner, its modules and components are in `web/editor/`. The standard capture gained eight editor screens (`19613b1a`): two runs of one commit differ by 0 pixels, a 1 px shift of the tree row fails the ten pictures that draw the tree, and base and branch match on 44 of 44. On the merged tree five editor gates, 429 unit specs and the golden master pass.
