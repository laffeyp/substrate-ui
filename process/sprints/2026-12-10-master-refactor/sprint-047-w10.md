---
id: 47
card: window-editor W10
status: closed
pass_kind: functional
---

# Sprint 047 — Delete the widget registry

## scope

`web/app/widgets.ts` has no product caller: only `web/app/__tests__/widgets.spec.ts` imports it (the window-editor plan, section 1 point 5 and its rows for both files). Confirm with a search over `web/`, `electron/` and `harness/`, then delete both files and any entry that names them (`knip.jsonc`, `eslint-suppressions.json`, `scripts/baselines/*.json`, `scripts/dead_code_baseline.json`).

This is card W10 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-w10 -b card/w10 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-w10`. Run `npm ci` there once; its Python runs through the sibling `../substrate`.

Commit on `card/w10` and push it (`git push -u origin card/w10`). Do not merge it. Do not remove the worktrees. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from your machine's temp or scratch folders.

## the tests to run

None: the deleted spec tested only the deleted module.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`git grep -n widgets -- web electron harness` finds no import of the deleted module; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `e1ce93d8`: `widgets.ts` and its spec deleted with their baseline and registry rows; no importer remained.
