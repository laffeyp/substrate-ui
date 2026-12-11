---
id: 21
card: substrate tests 2-D1
status: closed
pass_kind: functional
---

# Sprint 021 — The raw-kind-literal check reads a folder that does not exist

## scope

`tests/session/test_trigger_names_264.py` (about line 30) points at `src/substrate/topologies/session`; the session package is `src/substrate/session`. First commit: a test that asserts the folder exists and the glob finds more than 20 files; it fails. Second commit: point at the session package. If the check then finds raw kind literals, fix each in the product module, or, where a literal must stay, list it in the card's close with the reason.

This is card 2-D1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/session/test_trigger_names_264.py`, in the substrate repository. No other file, except a product module a check in this card shows to be wrong (card D1 only).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-st-d1 -b card/st-d1 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-st-d1` only. Commit on `card/st-d1` and push it (`git push -u origin card/st-d1`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/session/test_trigger_names_264.py -q`. Run nothing else: no other test file, no whole-suite run, no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The folder test fails at the first commit and the file passes at the last.

## signal report

In your final message: each commit's hash, and the test command's exit code and pass count at each commit.

## close

Closed 2026-12-10, merged into substrate `modular-refactor` as `34f5fa50`. Commits `a8478969` (folder test: 1 failed) and `ae8a4cb3` (5 passed). The real package has no raw kind literal.
