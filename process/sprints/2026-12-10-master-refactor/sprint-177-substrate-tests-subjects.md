---
id: 177
card: substrate tests 1-R2, 1-R3, 1-R5, 1-R8
status: closed
pass_kind: functional
---

# Sprint 177 — substrate's tests stand on their own topologies and split by subject

## scope

Cards substrate tests 1-R2, 1-R3, 1-R5, 1-R8 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Some halves landed with stage 3 and stage 4 moves (the research, agent library and pattern tests): do what is left, and list what was already done. `tests/agents/` and `research/tests/` are not this card's.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-substrate-tests-subjects -b card/substrate-tests-subjects modular-refactor`, then `uv sync --extra dev` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/substrate-tests-subjects.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/substrate-tests-subjects/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The test files this card writes, moves or splits, by path, before and after: the same test ids or a named map from old to new; `uv run ruff check .`, `uv run ruff format --check .`, `uv run lint-imports`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. 1-R2, 1-R3, 1-R5 and 1-R8, the stage-2 halves (`2ef24c27`, `151d0550`, `ce54a13a`, `d6a6140d`, registry `029af37a`). Collected tests 2,687 to 2,630: the record tests run over four records of their own and the parked session, in place of sixteen example records, and `test_four_characters_a_token_is_gone` is deleted as planned; no other test function is gone. 750 passed in the touched folders. Waiting with their homes, as the rows say: the example halves and the golden-master split for building blocks E1 and 1-M5, the orchestration halves and their path anchors for 1-M6, all stage 5. Checks pass on the merged tree.
