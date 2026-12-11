---
id: 69
card: electron-main M3
status: closed
pass_kind: functional
---

# Sprint 069 — electron-main M3

## scope

Do card M3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-electron-main.md` exactly as it says. Read that card in full, the rows it names, and the plan's sections it cites. Line numbers in the plan are from when it was written: read the files. The card's named gates and specs are its grades. Where it moves code into modules, each module is one thing, hides one decision and writes its own state.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-electron-m3 -b card/electron-m3 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-electron-m3`. Run `npm ci` and `npm run build` there once; its Python runs through the sibling `../substrate`. Commit on `card/electron-m3` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The card's own grades, each gate alone. If the card changes a file under `web/controller/`, `web/transport/`, `web/app/` or `web/reveal/`, also `npx tsx harness/golden_master.ts --compare` with its committed records unchanged. The specs `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists. A gate that fails is fixed here; never add one to `knownFailing`.

## the rules

- Write no new comments. Moved code keeps its comments that state what the code does; only comments that tell history go.
- If the commit hook refuses a commit, fix the cause.
- A baseline never rises, and nothing is trimmed, moved to another file or deleted to hold one. If a count would rise, the file is badly organized: say so in the report and stop, rather than shave it.

## artifact contract

The grades pass; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0.

## signal report

In your final message: each commit's hash, each command's exit code and count, and anything the card asked that you did not do, with why.

## close

Closed 2026-12-11. Commit `17d9ab04`: the trace is four modules in `electron/main/trace/` (files, the trace, the previous boot, the server-record follower); outside writes are calls (`noteWindowOpened`, `noteServerLoss`, `noteServerExit`, and `noteServerSpawned` for the fourth write the card missed); `application.ts` 1,867 to 1,535 lines at 100 columns; the loss gate with both plants, `fault_signals`, `invariant_signals`, `main_signals`, `main_import_clean` and `test:unit` pass. Checks pass on the merged tree.
