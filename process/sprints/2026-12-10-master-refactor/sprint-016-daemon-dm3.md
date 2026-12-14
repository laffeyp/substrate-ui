---
id: 16
card: daemon DM3
status: closed
pass_kind: functional
---

# Sprint 016 — /api/agent makes a folder outside the sessions folder

## scope

`agent_turn` builds `paths.sessions_base() / session_name` (`daemon/sessions/routes_agent.py` about 73) from the unvalidated `session` query parameter and runs `mkdir(parents=True)` (75), so `?session=../../x` makes a folder outside `~/.substrate/sessions`. The name must be one path component, as `SAFE_RECORD_NAME` (`records.py` about 45) requires. The `workspace` argument (70-75) goes through `resolve_workspace_arg` (`routes_open.py` about 67) with the same 400 that `POST /api/session` gives, so the route has no workspace rule of its own.

This is card DM3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (its stage-2 note and the DM3 entry). The plan's line numbers are from when it was written; read the files and find the code.

## files

daemon/sessions/routes_agent.py, tests/test_server_agent_compat.py. No other file.

## the test

Cases in `tests/test_server_agent_compat.py`: `session=../../x` answers 400 and makes no folder outside the base; a `workspace` that `resolve_workspace_arg` refuses gets the create route's answer. Commit the failing tests first, then the fix.

## where to work

Run from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`:
`git worktree add ../card-dm3 -b card/dm3 modular-refactor`. Work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-dm3` only. Its Python runs through the sibling `../substrate` (`uv run --project ../substrate ...`); run `npm ci` there only if a command needs `node_modules`. Commit on `card/dm3` and push it: `git push -u origin card/dm3`. Do not merge into `modular-refactor`. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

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

Closed 2026-12-10, merged as `65ee072e`. Commits `e174ab74` (7 failed, 5 passed) and `0a5a068d` (12 passed). The builder copied the record-name pattern into `routes_agent.py`; the supervisor moved it to `daemon/paths.py` as `SAFE_RECORD_NAME`, imported by `records.py` and `routes_agent.py` (`6ef1f75e`), so the pattern exists once. `test_server_agent_compat.py` 12 passed, `test_server_records_bundles.py` 6 passed.
