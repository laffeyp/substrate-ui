---
id: 22
card: substrate tests 2-D2
status: closed
pass_kind: functional
---

# Sprint 022 — A vocabulary test that compares a name with itself

## scope

`tests/session/test_session_prompt_vocabulary_v02.py` (about 85-92) asserts `PromptFragment.__name__ == PromptFragment.__name__`. Replace it with the check its docstring names: each kind constant in the session `vocabulary.py` equals its Struct's `__name__`.

This is card 2-D2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/session/test_session_prompt_vocabulary_v02.py`, in the substrate repository. No other file, except a product module a check in this card shows to be wrong (card D1 only).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-st-d2 -b card/st-d2 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-st-d2` only. Commit on `card/st-d2` and push it (`git push -u origin card/st-d2`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/session/test_session_prompt_vocabulary_v02.py -q`. Run nothing else: no other test file, no whole-suite run, no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file passes; changing one kind constant's string by hand makes the new test fail (try it, then undo it).

## signal report

In your final message: each commit's hash, and the test command's exit code and pass count at each commit.

## close

Closed 2026-12-10, merged into substrate `modular-refactor` as `46f52243`. Commit `a93266ca`: the test holds the 23 kind names as literals against their Structs; a one-letter change fails it. 9 passed.
