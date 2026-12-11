---
id: 53
card: controller 2
status: closed
pass_kind: functional
---

# Sprint 53 — Rename the controller layer and its files

## scope

`web/vm/` is the controller, and its file names are older names for what each file is. Do exactly what card 2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-controller.md` says, using the names in that plan's section 2:

- `web/vm/` becomes `web/controller/`.
- `session_controller.ts` becomes `run_controller.ts`, and `SessionController` becomes `RunController`.
- `pane_registry.ts` becomes `binding/pane_registry.ts`.
- The row files go to `record_view/`, and their 25 `fold…` functions become `project…`.
- `model_error.ts` becomes `model_error_summary.ts`.
- `kind_disposition.ts` and `rows.ts` become `row_table.ts`.

This card only moves and renames code. The page global `window.__vm` and its `snapshot()`, `LENS_CHANGED` and `data-lens-chip` keep their names: a later vocabulary card renames them. Use `git mv` so every move shows as a rename. Every importer, `.dependency-cruiser.cjs` rule, ESLint file list, `harness/library/product_imports.json`, `harness/gate_index.ts` path, `knip.jsonc`, `eslint-suppressions.json`, `scripts/baselines/*.json`, `scripts/dead_code_baseline.json`, `scripts/check_shape.py` table and `WORKING_AGREEMENT.md` registry row follows in the same commit.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-controller-2 -b card/controller-2 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-controller-2`. Run `npm ci` there once. Commit on `card/controller-2` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

`npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists the test files the change picks; it skips gates whose only change is imports or comments. Run its specs with `npx tsx --test <the listed spec files>` and its pytest files with `uv run --project ../substrate pytest <files> -q`. Run its gates only if it lists 10 or fewer; if it lists more, stop and report the list instead of running them.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`npm run build`, `npm run lint`, `npm run cycles`, the four `scripts/check_*.py` (`check_file_size`, `check_names`, `check_private_imports`, `check_gate_index`) and `python3 scripts/check_shape.py` exit 0; `npm run signals` passes; `git grep -n "web/vm/" -- ':!process' ':!runs' ':!BLACKBOARD.md'` prints nothing; `git diff -M --stat modular-refactor` shows the moves as renames; the tests above pass.

## signal report

In your final message: each commit's hash, each command's exit code and count, and the picker's list.

## close

Closed 2026-12-11, merged into modular-refactor. Commit `6b92ceaa`: 39 renames under `web/controller/`, `RunController`, `record_view/`, 24 `project…` functions (the plan counted `foldPark` twice), `row_table.ts`; `web/vm/controller/` flattened into `web/controller/` so no `controller/controller/` exists. Build, lint, cycles, the four checks, `check_shape.py` and `npm run signals` pass; 40 specs (205 tests) and 2 pytest files pass; `vm_smoke.ts` passes 12 of 12 steps. The 14 picked gates changed only `SessionController` to `RunController`, which the typecheck proves, so they were not run. The card's grep for `web/vm/` was too wide: what remains is in locked vocabulary versions, `_deprecated/`, `KIT_DIARY.md`, fixtures and the gitleaks baseline, all records; card 2a's version bump carries the live vocabulary strings. Accepted: `max-len` counts +2 in `turn_rows.ts` and +1 in one spec, from the longer names.
