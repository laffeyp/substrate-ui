---
id: 57
card: golden master regression (found at sprint 54)
status: closed
pass_kind: functional
---

# Sprint 57 — The golden master is broken: find the change that broke it, and fix it

## scope

`harness/golden_master.ts --compare` replays a scripted session and compares what the controller does with a committed record of correct behaviour. Every refactor card must leave it passing: it is the proof that a card changed no behaviour. It fails now. On `modular-refactor` at `36fdaf51` it stops with "scripted-session session stream: the stream did not end within 30 s"; at `7accbe5d` it hung for over an hour. Sprint 54's builder gave a likely cause: the gate replaces `ctrl.client` after the controller is built, but the controller's collaborators keep the client they were built with, so the recording wrap sees nothing.

1. **Find the last passing commit.** Bisect the first-parent history of `modular-refactor` (`git bisect start --first-parent 36fdaf51 <a commit where it passes>`): find a passing commit by walking back (try the start of this master refactor, `53c7e2ff`, then older commits of the branch). At each step: `npm ci` if `package.json` changed, `npm run build`, then run the gate with a 180-second limit (`perl -e 'alarm 180; exec @ARGV' npx tsx harness/golden_master.ts --compare`); a timeout counts as a failure. Report the first bad commit and what it changed.
2. **Fix it** on today's code, so the gate passes. Keep one client per controller: prefer passing the recording client in when the controller is built over patching it in afterwards. Do not regenerate the committed golden record to make the gate pass; if the record itself is wrong, stop and report why.
3. **List what landed after the first bad commit** that the golden master would have checked: every merge since then that touched `web/controller/`, `web/transport/`, `web/app/` or `web/reveal/`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-golden-master -b card/golden-master modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-golden-master`. Bisect in a second worktree of your own under the same folder (`git worktree add --detach ../card-golden-master-bisect 36fdaf51`), so the fix branch stays clean. Commit the fix on `card/golden-master` and push it. Do not merge it. Do not remove the worktrees. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

`golden_master --compare` (at each bisect step and after the fix), `npx tsx harness/vm_smoke.ts`, and the specs `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists for the fix. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`golden_master --compare` exits 0 on the fix branch with the committed record unchanged; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0.

## signal report

In your final message: the first bad commit and its change; the fix's commit hash; each command's exit code; the list from step 3.

## close

Closed 2026-12-11 by the supervisor. Cause: `f44fa024` (2026-12-10, the record stream moved into `stream_fold.ts`) and `b64fd8da` handed the controller's client to helpers at construction; the gate swapped `ctrl.client` afterwards, so its recording wrap saw no stream and the gate timed out. The app was never wrong; the gate lost its view of it. Fix: the gate wraps `deps.makeClient` and rebuilds pane 1, so the recording client is there from construction. `golden_master --compare` passes on the tip: 3 records, every stream identical to its committed capture, no fixture changed. That covers every merge made while the gate was broken. Last pass before: `c55baad8` (2026-12-06), confirmed by a run.
