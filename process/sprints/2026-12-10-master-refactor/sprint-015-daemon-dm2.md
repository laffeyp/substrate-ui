---
id: 15
card: daemon DM2
status: closed
pass_kind: functional
---

# Sprint 015 — A body that is not JSON answers 500 on two routes

## scope

`session_mcp` (`daemon/sessions/routes_turn.py` about 247) and `workspace_add` (`daemon/sessions/routes_catalog.py` about 85) call `read_json_body` with no `ValueError` branch; the error reaches `fault`, which traces `SERVER_FAULTED`. Every other route answers 400. Both answer 400 the way the other routes do.

This is card DM2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (its stage-2 note and the DM2 entry). The plan's line numbers are from when it was written; read the files and find the code.

## files

daemon/sessions/routes_turn.py, daemon/sessions/routes_catalog.py, tests/test_harness_drivers_129.py, tests/test_workspaces_route.py (new). No other file.

## the test

One case in `tests/test_harness_drivers_129.py` for `session_mcp` and one in a new `tests/test_workspaces_route.py` for `workspace_add`: a body that is not JSON answers 400. Commit the failing tests first, then the fix.

## where to work

Run from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`:
`git worktree add ../card-dm2 -b card/dm2 modular-refactor`. Work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-dm2` only. Its Python runs through the sibling `../substrate` (`uv run --project ../substrate ...`); run `npm ci` there only if a command needs `node_modules`. Commit on `card/dm2` and push it: `git push -u origin card/dm2`. Do not merge into `modular-refactor`. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the tests for the code that changed: the card's test file (`uv run --project ../substrate pytest <file> -q`), then `npx tsx scripts/smallest_test_set.ts --base modular-refactor --run`. Never run `gates:electron`, `npm test`, or the whole pytest suite.

## the rules

- Write no comments.
- If a check in the commit hook refuses a commit, fix the cause.

## artifact contract

| Command | Exit |
|---|---|
| the card's test file at the failing-test commit | 1 |
| the card's test file at the fix commit | 0 |
| `npx tsx scripts/smallest_test_set.ts --base modular-refactor --run` | 0 |
| `python3 scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` | 0 |

## signal contract

- Emits: none new. `SERVER_FAULTED` stops firing for the inputs this card fixes.
- The vocabulary is not modified.

## signal report

In your final message: each commit's hash; each command's exit code and pass count; the test-set script's chosen specs and gates.

## close

Closed 2026-12-10, merged as `bb9e8925`. Commits `3a1e37b1` (2 failed, 6 passed) and `e768d1f4` (8 passed). Both routes answer 400 to a body that is not JSON.
