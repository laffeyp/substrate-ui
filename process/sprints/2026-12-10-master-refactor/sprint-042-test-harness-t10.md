---
id: 42
card: test harness 1 T10
status: closed
pass_kind: functional
---

# Sprint 042 — search_worker_stall under 500 lines

## scope

`harness/search_worker_stall.ts` is 541 lines at 100 columns. Split it per its row in the plan: lines about 1-38 and 160-341 and 411-430 stay in `harness/search_worker_stall.ts`; the service-host thread and `WindowLink` fixture (about 39-158) go to `harness/service_host_thread.ts`; cases D1-D3 (about 343-409) go to `harness/search_worker_pool.ts`, a second test. Each file under 500 lines. Add `search_worker_pool` to `harness/gate_index.ts` beside `search_worker_stall`, and to `package.json` as `test:search-worker-pool`. The cases keep their assertions.

This is card T10 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## files

`harness/search_worker_stall.ts`, `harness/service_host_thread.ts (new)`, `harness/search_worker_pool.ts (new)`, `harness/gate_index.ts`, `package.json`, `harness/library/product_imports.json if dependency-cruiser needs it`, `scripts/baselines/file_size.json (the entry for search_worker_stall removed)`, `eslint-suppressions.json (pruned)`, in the substrate-ui repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-t10 -b card/t10 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-t10`. Its Python runs through the sibling `../substrate`; run `npm ci` there once. Commit on `card/t10` and push it (`git push -u origin card/t10`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

The two Node tests named in the artifact contract (they run in Node, no Electron). Nothing else.

## the rules

- Write no comments of your own; docstrings that state what a public function does are allowed where the card asks for them.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`npm run test:search-worker-stall` exits 0; `SEARCH_STALL_PLANT=loop npm run test:search-worker-stall` exits 1; `npm run test:search-worker-pool` exits 0; `check_file_size.py`, `check_gate_index.py`, `npm run lint`, `npm run cycles` exit 0.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `650e2b4a`: three files of 307, 144 and 122 lines at 100 columns; `search_worker_pool` indexed and given an npm script; stall 17 pass, planted loop exits 1, pool 4 pass. The supervisor moved the copied `NO_MATCH` into `service_host_thread.ts` (`bad1e57d`). The copied `check` stays until card T8 makes one for the three Node tests.
