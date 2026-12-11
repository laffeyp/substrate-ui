---
id: 57
card: controller G1 (new; a defect found at sprint 54)
status: pending
pass_kind: functional
---

# Sprint 57 — golden_master records nothing

## scope

`harness/golden_master.ts --compare` fails: on `modular-refactor` at `36fdaf51` it stops with "scripted-session session stream: the stream did not end within 30 s", and on `7accbe5d`, before the controller cards, it hung for an hour. The builder of sprint 54 found why: the harness replaces `ctrl.client` after the controller is built, but the controller's collaborators copied `client` into their host objects when they were built, so the wrap records nothing. Fix it so the gate passes, preferring the change that keeps one client per controller; remove `golden_master` from `knownFailing` in `harness/gate_index.ts` in the same commit.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-golden-master -b card/golden-master modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-golden-master`. Run `npm ci` and `npm run build` there once. Commit on `card/golden-master` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

`npx tsx harness/golden_master.ts --compare` (it must pass; if it compares against a committed fixture, the fixture must not be regenerated unless the card's fix changes what is recorded, and then say why). `npx tsx harness/vm_smoke.ts`. The specs `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`golden_master --compare` exits 0; `golden_master` is gone from `knownFailing`; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0.

## signal report

In your final message: each commit's hash, each command's exit code and count, and the cause you found.
