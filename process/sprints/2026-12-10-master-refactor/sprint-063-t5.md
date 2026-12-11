---
id: 63
card: test harness 1 T5
status: closed
pass_kind: functional
---

# Sprint 063 — test harness 1 T5

## scope

Do card T5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` exactly as it says. Read that card in full, the rows it names, and the plan's sections it cites. Where it names a file's line numbers, they are from when the plan was written: read the file. Where the card names gates or specs as its grades, those are this card's tests. Where it splits a file, each new module is one thing, hides one decision and writes its own state; nothing is trimmed or deleted to fit the size check.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-t5 -b card/t5 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-t5`. Run `npm ci` and `npm run build` there once; its Python runs through the sibling `../substrate`. Commit on `card/t5` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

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

Closed 2026-12-11. Commit `5f9d706d`: four pixel modules renamed; `screenshot_colours.ts` holds the reads three editor gates copied, and four more call it. `pixel:diff` against a capture of the code before the card: 28 of 28 identical. The seven editor gates pass. The committed November pixel baselines differ from a fresh capture in all 28 frames; that is not this card's doing, and it is reported to the Architect. Checks pass on the merged tree.
