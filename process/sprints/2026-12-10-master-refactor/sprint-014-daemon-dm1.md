---
id: 14
card: daemon DM1
status: closed
pass_kind: functional
---

# Sprint 014 — A Content-Length that is not an integer gets no answer or a 500

## scope

`Exchange._refuse_foreign_host` (`daemon/exchange.py` about line 180) runs `int(...)` on Content-Length outside the `try` of every `do_*` method (`daemon/handler.py` 270, 284, 300, 314, 332): the client gets no response and `SERVER_UNCAUGHT` is not written. The same `int(...)` at `exchange.py` about 190 (`read_json_body`) and in `cli_pty_stdin_endpoint` (`daemon/drivers/routes.py` about 71) answers 500 with `SERVER_FAULTED`. All three become one parse that answers 400 and closes the connection. `_body_unread` (`exchange.py` 84-87) already treats such a header as unread.

This is card DM1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (its stage-2 note and the DM1 entry). The plan's line numbers are from when it was written; read the files and find the code.

## files

daemon/exchange.py, daemon/handler.py, daemon/drivers/routes.py, tests/test_server_security_boundary_110.py. No other file.

## the test

New cases in `tests/test_server_security_boundary_110.py`: `Content-Length: abc` on `POST /api/session` and on `POST .../pty/stdin/<id>` each answer 400. Commit the failing test first, then the fix.

## where to work

Run from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`:
`git worktree add ../card-dm1 -b card/dm1 modular-refactor`. Work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-dm1` only. Its Python runs through the sibling `../substrate` (`uv run --project ../substrate ...`); run `npm ci` there only if a command needs `node_modules`. Commit on `card/dm1` and push it: `git push -u origin card/dm1`. Do not merge into `modular-refactor`. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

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

Closed 2026-12-10, merged as `be581d13`. Commits `28a74934` (failing tests: 2 failed, 11 passed) and `811b256d` (13 passed). One parse, `Exchange.declared_length()`, answers 400 and closes the connection; `handler.py` needed no change. The test-set run was stopped: it picked far too much (see section 9 item 5 of the plan).
