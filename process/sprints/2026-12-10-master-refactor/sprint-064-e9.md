---
id: 64
card: test harness 2e E9
status: closed
pass_kind: functional
---

# Sprint 064 — test harness 2e E9

## scope

Do card E9 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2e.md` exactly as it says. Read that card in full, the rows it names, and the plan's sections it cites. Where it names a file's line numbers, they are from when the plan was written: read the file. Where the card names gates or specs as its grades, those are this card's tests. Where it splits a file, each new module is one thing, hides one decision and writes its own state; nothing is trimmed or deleted to fit the size check.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-e9 -b card/e9 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-e9`. Run `npm ci` and `npm run build` there once; its Python runs through the sibling `../substrate`. Commit on `card/e9` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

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

Closed 2026-12-11. Commit `4a784196`: `structure_lists_producers` reads the record by the controller's own id and waits on its graph; `tool_output_text` pins the 9,000-line stream's too-large notice (52,927 bytes) as today's behaviour, which the kernel-cap card rewrites when it lands. The four picked gates passed alone. Checks pass on the merged tree.
