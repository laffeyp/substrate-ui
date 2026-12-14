---
id: 70
card: test harness 2b H2b-5
status: closed
pass_kind: functional
---

# Sprint 070 — test harness 2b H2b-5

## scope

Do card H2b-5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2b.md` exactly as it says. Read that card in full, the rows it names, and the plan's sections it cites. Line numbers in the plan are from when it was written: read the files. The card's named gates and specs are its grades. Where it moves code into modules, each module is one thing, hides one decision and writes its own state.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-h2b-5 -b card/h2b-5 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-h2b-5`. Run `npm ci` and `npm run build` there once; its Python runs through the sibling `../substrate`. Commit on `card/h2b-5` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The card's own grades, each gate alone. If the card changes a file under `web/controller/`, `web/transport/`, `web/app/` or `web/reveal/`, also `npx tsx harness/golden_master.ts --compare` with its committed records unchanged. The specs `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists. A gate that fails is fixed here; never add one to `knownFailing`.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.
- A baseline never rises, and nothing is trimmed, moved to another file or deleted to hold one. If a count would rise, the file is badly organized: say so in the report and stop, rather than shave it.

## artifact contract

The grades pass; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0.

## signal report

In your final message: each commit's hash, each command's exit code and count, and anything the card asked that you did not do, with why.

## close

Closed 2026-12-11. Commit `95891b41`: `harness/shakeout/lib/editor_pixels.ts` moved whole to `harness/pixel/editor_anchor_reading.ts`; 17 importers follow; three gates pass alone. Checks pass on the merged tree.
