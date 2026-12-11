---
id: 17
card: daemon DM4
status: closed
pass_kind: functional
---

# Sprint 017 — A sign-in terminal's exit code is usually null

## scope

The drain thread records `proc.returncode` (`daemon/drivers/login.py` about 144) without a `wait()`, and `poll()` has run only after a read that returned bytes (130). `tests/test_pty_routes_characterization.py` 53-64 documents this as 30 of 30 runs null. The drain calls `proc.wait()` after end-of-file.

This is card DM4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (its stage-2 note and the DM4 entry). The plan's line numbers are from when it was written; read the files and find the code.

## files

daemon/drivers/login.py, tests/test_pty_routes_characterization.py. No other file.

## the test

Narrow `_exit(code)` in `tests/test_pty_routes_characterization.py` to the exit code alone, no null. Commit the narrowed test first (it fails), then the fix.

## where to work

Run from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`:
`git worktree add ../card-dm4 -b card/dm4 modular-refactor`. Work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-dm4` only. Its Python runs through the sibling `../substrate` (`uv run --project ../substrate ...`); run `npm ci` there only if a command needs `node_modules`. Commit on `card/dm4` and push it: `git push -u origin card/dm4`. Do not merge into `modular-refactor`. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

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

Closed 2026-12-10, merged as `23419ca8`. Commits `a570eea7` (7 failed, 7 passed) and `b9217d02` (14 passed). The drain waits for the child after end-of-file, so the exit frame carries the code.
