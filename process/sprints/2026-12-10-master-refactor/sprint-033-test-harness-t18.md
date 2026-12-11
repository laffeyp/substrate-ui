---
id: 33
card: test harness 1 T18
status: closed
pass_kind: functional
---

# Sprint 033 — A gate reads the planning archive

## scope

`harness/shakeout/editor_markdown_links.ts` (about 52) reads `process/archive/RUNBOOK-2026-11-12-project-r10.md` as its fixture, so moving a planning record breaks a gate. Copy that file to `harness/fixtures/markdown/runbook.md` and point the gate at the copy.

This is card T18 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`harness/shakeout/editor_markdown_links.ts`, `harness/fixtures/markdown/runbook.md`, in the substrate-ui repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-t18 -b card/t18 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-t18` only. Its Python runs through the sibling `../substrate`. Commit on `card/t18` and push it (`git push -u origin card/t18`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

The one gate: `npx tsx harness/shakeout/editor_markdown_links.ts` (run `npm ci` and `npm run build` first in the new worktree). Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The gate passes, and it names no `process/` path.

## signal report

In your final message: each commit's hash, and each test command's exit code and pass count.

## close

Closed 2026-12-10. Commit `4c0262af`: the runbook copied to `harness/fixtures/markdown/runbook.md`; one `max-len` suppression pruned. The gate passed twice.
