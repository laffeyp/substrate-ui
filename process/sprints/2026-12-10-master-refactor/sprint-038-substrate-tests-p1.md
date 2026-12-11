---
id: 38
card: substrate tests 1-P1
status: closed
pass_kind: functional
---

# Sprint 038 — The baseline of collected test ids

## scope

Later cards in this layer must show they lost no test. Record the collected test ids of substrate (`uv run pytest --collect-only -q` in the new worktree) into `process/planning/2026-12-10-master-refactor/baseline-substrate-tests.txt` in the substrate-ui repository, one id per line, sorted, with a first line giving the substrate commit and the count. Collect only: run no test. The ids file is the only file written. Write it in a second worktree of substrate-ui made the same way (`git worktree add ../card-p1-ui -b card/p1-ui modular-refactor` from the substrate-ui worktree) and push that branch; the substrate branch has no commit.

This is card 1-P1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui), and ruling 6 and section 9 of the master plan beside it. Line numbers are from when the plan was written; read the files and find the code.

## files

`process/planning/2026-12-10-master-refactor/baseline-substrate-tests.txt (substrate-ui)`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-p1 -b card/p1 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-p1`. Run `uv sync --extra dev` there once. Commit on `card/p1` and push it (`git push -u origin card/p1`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

None: this card runs no test.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file exists; its line count less one equals the count pytest prints.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-10. Commit `ed45f3c0`: `baseline-substrate-tests.txt`, 2,543 collected ids at substrate `4543a7f5`. Ids only: the plan's pass-or-fail column would need the whole suite run, which section 9 item 5 rules out.
