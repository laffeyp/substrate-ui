---
id: 59
card: controller 10
status: pending
pass_kind: functional
---

# Sprint 059 — The page's direct path to the daemon goes

## scope

Do exactly what card 10 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-controller.md` says: `web/reveal.ts` (about 44-46) picks between two clients at boot. The direct one, `BrowserSubstrateClient` with `browserFetch` and `browserEvents` (in `web/transport/substrate_client.ts`), is what the page used before the window host, a second copy of the window host's link (master ruling 24). Delete it, the boot choice, and the three harnesses that kept the copies equal (`harness/fetch_json_parity.ts`, `harness/daemon_fetch_parity.ts`, `harness/daemon_events_parity.ts`), with their `package.json` scripts and `harness/gate_index.ts` entries. The answer reading stays in `web/transport/pane_port_client.ts`, its one home. If the golden master or any other gate builds its pane through the deleted client, it moves to the client the page uses in Electron in the same commit, and its committed records must still match unchanged.

Line numbers in the plan are from when it was written; read the files and find the code.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-controller-10 -b card/controller-10 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-controller-10`. Run `npm ci` and `npm run build` there once; its Python runs through the sibling `../substrate`. Commit on `card/controller-10` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

The card's grades: `npx tsx harness/vm_smoke.ts`; `npx tsx harness/golden_master.ts --compare` (must pass with every committed record unchanged); `npx tsx harness/shakeout/stream_resume.ts`; the plan's check 10. Then the specs `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists. A gate that fails is fixed in this card; never add it to `knownFailing`.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.
- A baseline never rises: fix the code instead.

## artifact contract

The grades pass; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0; no baseline count rises.

## signal report

In your final message: each commit's hash, and each command's exit code and count.
