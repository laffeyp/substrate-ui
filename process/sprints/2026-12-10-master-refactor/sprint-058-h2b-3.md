---
id: 58
card: test harness 2b H2b-3
status: superseded
pass_kind: functional
---

# Sprint 58 — Split the shared launch and multi-pane helpers

## scope

Do exactly what card H2b-3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2b.md` says, by the rows for `harness/shakeout/lib/electron.ts` and `harness/shakeout/lib/multipane.ts`: split both by range into the library modules their rows name (`harness/library/{launch,trace_reading,window_reading,binding,pane_driving,code_fixture_workspace}.ts` and `harness/shakeout/multiple_pane_steps.ts`), moving code unchanged in a first commit. In a second commit, `bindPaneAsUser` gains `{ length, tone }` options and `harness/shakeout/length_tone_rows.ts` (about 19-32) calls it instead of its own copy. Every importer, `knip.jsonc`, `eslint-suppressions.json`, `harness/library/product_imports.json` and the baselines follow (baseline changes go in `scripts/baselines/entries/card-h2b-3.json`).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-h2b-3 -b card/h2b-3 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-h2b-3`. Run `npm ci` and `npm run build` there once. Commit on `card/h2b-3` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The plan's gates, each alone: `lens_signals`, `language_rule_ellipsis`, `length_tone_rows`, `editor_two_panes`, `editor_focus_switches`, `editor_unsaved_per_pane` (`npx tsx harness/run_gates.ts --names <name>` or the gate file). `npx tsc -p harness`. Nothing else: the many gates whose only change is an import path are covered by the typecheck.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The six gates pass; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0; the first commit's moves pass `git diff --color-moved` as moves.

## signal report

In your final message: each commit's hash, each command's exit code and count.

## closed as superseded

2026-12-13. Sprint 60 is this card under its final number, closed 2026-12-11 (merge `816e4a22`); the number 58 went to the card that shrinks the baselines.
