---
id: 60
card: test harness 2b H2b-3
status: closed
pass_kind: functional
---

# Sprint 060 — Split the shared launch and multi-pane helpers

## scope

Do exactly what card H2b-3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2b.md` says, by the rows for `harness/shakeout/lib/electron.ts` and `harness/shakeout/lib/multipane.ts`: split both by range into the library modules their rows name (`harness/library/{launch,trace_reading,window_reading,binding,pane_driving,code_fixture_workspace}.ts` and `harness/shakeout/multiple_pane_steps.ts`), moving code unchanged in a first commit. In a second commit, `bindPaneAsUser` gains `{ length, tone }` options and `harness/shakeout/length_tone_rows.ts` (about 19-32) calls it instead of its own copy. Every importer, `knip.jsonc`, `eslint-suppressions.json`, `harness/library/product_imports.json` and the baselines follow.

Line numbers in the plan are from when it was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-h2b-3 -b card/h2b-3 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-h2b-3`. Run `npm ci` and `npm run build` there once; its Python runs through the sibling `../substrate`. Commit on `card/h2b-3` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The card's grades: each alone: `lens_signals`, `language_rule_ellipsis`, `length_tone_rows`, `editor_two_panes`, `editor_focus_switches`, `editor_unsaved_per_pane`; `npx tsc -p harness`; `npx tsx harness/golden_master.ts --compare` (it imports the launch helpers). Then the specs `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists. A gate that fails is fixed in this card; never add it to `knownFailing`.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.
- A baseline never rises: fix the code instead.

## artifact contract

The grades pass; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0; no baseline count rises.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commits `d104999b` (the split: six library modules and `multiple_pane_steps.ts`, 186 importers) and `8763af66` (`bindPaneAsUser` takes length and tone; `length_tone_rows.ts` drops its copy). The six named gates, `tsc -p harness` and the picked 89 specs and 29 gates pass; the supervisor reran the golden master (3 records identical) and every check on the merged tree. No baseline rose, but in 12 files over 500 lines the builder held the size count by deleting blank lines around the import block, which the split had grown by 1 or 2 lines; those files are still due their own splits.
