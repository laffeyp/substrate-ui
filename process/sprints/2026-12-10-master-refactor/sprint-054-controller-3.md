---
id: 54
card: controller 3
status: closed
pass_kind: functional
---

# Sprint 054 — Split the controller's types and wire file by owner; move whole collaborators

## scope

Do exactly what card 3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-controller.md` says, using its section 2 for where each type and function goes: `types.ts` and `wire.ts` split by owner, `Snapshot` becomes `PaneView`, and the named collaborators move whole (`catalog_reads.ts` to `catalog/catalog.ts`; `loadTopologyGraph` and `language.ts`'s fetch to `kernel_projections.ts`; `settings.ts` and `setLanguage` to `manifest_edit.ts`; `picks.ts` to `session_form.ts`; `session_work.ts` to `run_listing.ts`; `studio.ts` to `session_lifecycle.ts`; `turns.ts` to `input.ts`; `slash.ts` to `slash_commands.ts`). Fields and functions move together, unchanged. The page global `__vm` and its `snapshot()` keep their names (card 2a renames them). Use `git mv` where a file moves whole.

Line numbers in the plan are from when it was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-controller-3 -b card/controller-3 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-controller-3`. Run `npm ci` there once; its Python runs through the sibling `../substrate`. Commit on `card/controller-3` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The card's own grades: The plan's checks 1 (all but the rules cards 12 and 13 make pass) and 11. Then `npx tsx scripts/smallest_test_set.ts --base modular-refactor`: run its specs (`npx tsx --test <files>`) and pytest files; run its gates only if it lists 10 or fewer, otherwise report the list. A gate whose only change is a renamed identifier the typecheck covers need not run; say which. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`npm run build`, `npm run lint`, `npm run cycles`, `check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py` exit 0; the grades above pass; moves show as renames in `git diff -M --stat modular-refactor`.

## signal report

In your final message: each commit's hash, each command's exit code and count, and the picker's list.

## close

Closed 2026-12-11, merged as `36fdaf51`. Commit `2cdf0bf0`: types and wire split by owner, `Snapshot` is `PaneView`, eight collaborators moved with class names `Catalog`, `RunListing`, `SessionForm`, `SessionLifecycle`, `Input`, `ManifestEdit`, `SlashCommands`, `KernelProjections`; 32 specs (177 tests) and `vm_smoke.ts` pass. `golden_master` fails, and failed before the controller cards (it hung an hour at `7accbe5d`); it is held as known failing until sprint 57.
