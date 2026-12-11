---
id: 20
card: substrate tests 1-X4
status: closed
pass_kind: functional
---

# Sprint 020 — Eight test files without the SPDX header

## scope

These eight files lack the two header lines every other source file opens with (`# SPDX-License-Identifier: ...` and `# Copyright (C) 2026 Peter Laffey`; copy them exactly from a neighbouring test file): `tests/models/test_cli_responder_cancel_102.py`, `tests/kernel/test_producer_timeout_error.py`, `tests/record/test_read_last_envelope_310.py`, `tests/record/test_record_integrity_250.py`, `tests/session/test_delegate_reaches_an_ended_or_vanished_session.py`, `tests/session/test_delegate_via_standing_session.py`, `tests/session/test_kind_constants_match_structs_107.py`, `tests/session/test_language_lines_pairs_by_record_order.py`. Add the header; change nothing else.

This is card 1-X4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/models/test_cli_responder_cancel_102.py`, `tests/kernel/test_producer_timeout_error.py`, `tests/record/test_read_last_envelope_310.py`, `tests/record/test_record_integrity_250.py`, `tests/session/test_delegate_reaches_an_ended_or_vanished_session.py`, `tests/session/test_delegate_via_standing_session.py`, `tests/session/test_kind_constants_match_structs_107.py`, `tests/session/test_language_lines_pairs_by_record_order.py`, in the substrate repository. No other file, except a product module a check in this card shows to be wrong (card D1 only).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-st-x4 -b card/st-x4 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-st-x4` only. Commit on `card/st-x4` and push it (`git push -u origin card/st-x4`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/models/test_cli_responder_cancel_102.py tests/kernel/test_producer_timeout_error.py tests/record/test_read_last_envelope_310.py tests/record/test_record_integrity_250.py tests/session/test_delegate_reaches_an_ended_or_vanished_session.py tests/session/test_delegate_via_standing_session.py tests/session/test_kind_constants_match_structs_107.py tests/session/test_language_lines_pairs_by_record_order.py -q`. Run nothing else: no other test file, no whole-suite run, no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

Every file under `tests/` opens with the header (`git ls-files 'tests/*.py' | xargs grep -L SPDX-License-Identifier` prints nothing), and the eight files pass.

## signal report

In your final message: each commit's hash, and the test command's exit code and pass count at each commit.

## close

Closed 2026-12-10, merged into substrate `modular-refactor` as `bfbe1e3b`. Commits `82e1a03a` (the eight named files) and `22e2dbb4` (the supervisor added the header to 18 more files the plan missed). No file under `tests/` lacks the header; the 18 files' tests pass (51).
