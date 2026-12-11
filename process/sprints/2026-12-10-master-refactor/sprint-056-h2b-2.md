---
id: 56
card: test harness 2b H2b-2
status: closed
pass_kind: functional
---

# Sprint 056 — Six harness library modules move to harness/library/

## scope

Do exactly what card H2b-2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2b.md` says: `git mv` `harness/shakeout/lib/scratch.ts` to `harness/library/scratch_folders.ts`, `procs.ts` to `process_lookup.ts`, `daemon_api.ts` to `daemon_client.ts` (and `sessionApi` in `window_load.ts` becomes a call of it, as that file's header says), `long_session.ts` to `long_session_fixture.ts`, `long_pane_views.ts` and `transcript_reveal.ts` keep their names. Every importer, `harness/library/product_imports.json`, `harness/gate_index.ts`, `knip.jsonc`, `eslint-suppressions.json` and the baselines follow in the same commit.

Line numbers in the plan are from when it was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-h2b-2 -b card/h2b-2 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-h2b-2`. Run `npm ci` there once; its Python runs through the sibling `../substrate`. Commit on `card/h2b-2` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The card's own grades: `npx tsc -p harness` exits 0; the four gates the plan names pass, each run alone: `late_answer`, `left_arrow_folds_workspace` (or the gate the index names for it), `drawing_thread_free`. Then `npx tsx scripts/smallest_test_set.ts --base modular-refactor`: run its specs (`npx tsx --test <files>`) and pytest files; run its gates only if it lists 4 or fewer, otherwise report the list. A gate whose only change is a renamed identifier the typecheck covers need not run; say which. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`npm run build`, `npm run lint`, `npm run cycles`, `check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py` exit 0; the grades above pass; moves show as renames in `git diff -M --stat modular-refactor`.

## signal report

In your final message: each commit's hash, each command's exit code and count, and the picker's list.

## close

Closed 2026-12-11, merged as `36fdaf51`. Commit `e1ef2644`: six modules in `harness/library/`, 83 importers rewritten; `late_answer`, `left_folds_workspace` and `drawing_thread_free` pass.
