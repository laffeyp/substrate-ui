---
id: 66
card: test harness 2b H2b-9
status: closed
pass_kind: functional
---

# Sprint 066 — test harness 2b H2b-9

## scope

Do card H2b-9 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2b.md` exactly as it says. Read that card in full, the rows it names, and the plan's sections it cites. Where it names a file's line numbers, they are from when the plan was written: read the file. Where the card names gates or specs as its grades, those are this card's tests. Where it splits a file, each new module is one thing, hides one decision and writes its own state; nothing is trimmed or deleted to fit the size check.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-h2b-9 -b card/h2b-9 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-h2b-9`. Run `npm ci` and `npm run build` there once; its Python runs through the sibling `../substrate`. Commit on `card/h2b-9` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The card's own grades, each gate alone. If the card changes a file under `web/controller/`, `web/transport/`, `web/app/` or `web/reveal/`, also `npx tsx harness/golden_master.ts --compare` with its committed records unchanged. The specs `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists. A gate that fails is fixed here; never add one to `knownFailing`.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.
- A baseline never rises.

## artifact contract

The grades pass; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0.

## signal report

In your final message: each commit's hash, each command's exit code and count, and anything the card asked that you did not do, with why.

## close

Closed 2026-12-11. Commit `40d6525c`: `repositoryScratchDir` makes the gate's folder under `harness/.scratch/`, removed on exit and ignored by git; a killed run leaves nothing in `git status`; four id-length suppressions gone. Checks pass on the merged tree.
