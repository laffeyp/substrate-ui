---
id: 31
card: substrate tests 2-R4
status: closed
pass_kind: functional
---

# Sprint 031 — Shipped prompt paths

## scope

`tests/session/test_prompt_fragment_role.py` (about 42-44) finds the shipped prompts folder by going three parents above the test file. It takes the folder from the roles module instead.

This is card 2-R4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/session/test_prompt_fragment_role.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-r4 -b card/r4 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r4` only. Run `uv sync --extra dev` there once before testing. Commit on `card/r4` and push it (`git push -u origin card/r4`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/session/test_prompt_fragment_role.py -q`. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The file passes, and no `parent.parent.parent` remains in it.

## signal report

In your final message: each commit's hash, and each test command's exit code and pass count.

## close

Closed 2026-12-10. Commit `f8e2f9b0`: the folder comes from `substrate.session.roles._shipped_prompts_dir()`, the module the test tests. 7 passed. The five substrate cards merged together: 34 passed with the sandbox helper's four users.
