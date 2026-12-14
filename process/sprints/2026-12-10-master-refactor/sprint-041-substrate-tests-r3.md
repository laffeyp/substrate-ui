---
id: 41
card: substrate tests 2-R3
status: closed
pass_kind: functional
---

# Sprint 041 — Retired migration oracles, all six at once

## scope

Sprints 431-436 moved tool bodies to typed argument Structs; six test files prove it by comparing each tool body with a frozen copy of the old one: three copies in `tests/support/` (`delegate_pre_seam_434.py`, `substrate_tools_pre_seam_436.py`, `tools_pre_seam_435.py`, compared through `tool_bytes.py`) and three inline (`test_tool_args_seam_431.py` about 35-53, `test_tool_args_read_family_432.py` about 47-190, `test_tool_args_rest_of_suite_433.py` about 48-331). The migration is done; the old bodies are dead code.

At the card's start, run the comparison once and write each case's outcome as a literal in the test table: each parametrized case keeps its inputs and gains its expected output. Then delete every old body, the three `*_pre_seam_*.py` files, `tool_bytes.py` and `assert_tool_bytes_identical`. `tests/fixtures/tool_schemas_437.json` stays. List in the signal report every deleted parametrized id and the pinned id that replaces it.

This is card 2-R3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## files

`tests/topologies/tool_loop/test_tool_args_seam_431.py`, `tests/topologies/tool_loop/test_tool_args_read_family_432.py`, `tests/topologies/tool_loop/test_tool_args_rest_of_suite_433.py`, `tests/topologies/tool_loop/test_tool_args_delegate_434.py`, `tests/topologies/tool_loop/test_tool_args_skill_and_runs_435.py`, `tests/topologies/tool_loop/test_tool_args_substrate_tools_436.py`, `tests/topologies/tool_loop/test_tool_args_contract_437.py`, `tests/support/delegate_pre_seam_434.py (deleted)`, `tests/support/substrate_tools_pre_seam_436.py (deleted)`, `tests/support/tools_pre_seam_435.py (deleted)`, `tests/support/tool_bytes.py (deleted)`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-r3 -b card/r3 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-r3`. Run `uv sync --extra dev` there once. Commit on `card/r3` and push it (`git push -u origin card/r3`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run pytest tests/topologies/tool_loop/test_tool_args_seam_431.py tests/topologies/tool_loop/test_tool_args_read_family_432.py tests/topologies/tool_loop/test_tool_args_rest_of_suite_433.py tests/topologies/tool_loop/test_tool_args_delegate_434.py tests/topologies/tool_loop/test_tool_args_skill_and_runs_435.py tests/topologies/tool_loop/test_tool_args_substrate_tools_436.py tests/topologies/tool_loop/test_tool_args_contract_437.py -q`, once at the start (the count before) and once at the end. Nothing else.

## the rules

- Write no comments of your own; docstrings that state what a public function does are allowed where the card asks for them.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The seven `test_tool_args_*` files pass; every deleted case id maps to one pinned case; `grep -rn 'pre_seam\|tool_bytes\|assert_tool_bytes_identical' tests` prints nothing.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `813fa230`: the old tool bodies, the three `*_pre_seam_*` files and `assert_tool_bytes_identical` are deleted; each case is a literal. 314 tests became 545 (one id per case). The card was wrong to delete `tests/support/tool_bytes.py`: twelve other files use its shared doubles, which card 2-F1 moves; the file stays, trimmed. The 236 old-to-new ids are in `process/planning/2026-12-10-master-refactor/id-map-substrate-tests-2-R3.txt`.
