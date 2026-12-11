---
id: 23
card: substrate tests 2-D3
status: closed
pass_kind: functional
---

# Sprint 023 — The session record pin skips and asserts nothing

## scope

`tests/session/test_session_topology_bundled.py`: line about 111 is a bare `assert_sequence` whose result is not asserted, and lines about 67-71 and 89-93 skip when the committed record is missing. First commit: the pin fails when the record is absent instead of skipping. Then the `assert_sequence` call is asserted over the head of the record.

This is card 2-D3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/session/test_session_topology_bundled.py`, in the substrate repository. No other file, except a product module a check in this card shows to be wrong (card D1 only).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-st-d3 -b card/st-d3 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-st-d3` only. Commit on `card/st-d3` and push it (`git push -u origin card/st-d3`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/session/test_session_topology_bundled.py -q`. Run nothing else: no other test file, no whole-suite run, no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file passes with the record present; with the record moved aside it fails, not skips (try it, then restore).

## signal report

In your final message: each commit's hash, and the test command's exit code and pass count at each commit.

## close

Closed 2026-12-10, merged into substrate `modular-refactor` as `ef0ca634`. Commits `5607d0fc` and `32b34b5b`: a missing record fails instead of skipping; the first 12 envelopes are asserted. 4 passed.
