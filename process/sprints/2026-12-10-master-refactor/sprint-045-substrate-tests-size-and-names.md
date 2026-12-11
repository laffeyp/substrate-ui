---
id: 45
card: substrate tests, follow-up to 2-R3, 1-P3 and 1-P4
status: pending
pass_kind: functional
---

# Sprint 45 — The pinned tool tables as data, and full names

## scope

Card 2-R3 replaced the frozen old tool bodies with literal expected results written into the test files. The tables made four files too long for the size check (500 lines at 100 columns; the baseline only shrinks):

| File | Lines at 100 columns | Baseline |
|---|---|---|
| `tests/topologies/tool_loop/test_tool_args_substrate_tools_436.py` | 2,209 | 634 |
| `tests/topologies/tool_loop/test_tool_args_rest_of_suite_433.py` | 1,425 | 864 |
| `tests/topologies/tool_loop/test_tool_args_skill_and_runs_435.py` | 879 | none (500) |
| `tests/topologies/tool_loop/test_tool_args_read_family_432.py` | 519 | none (500) |

1. **The tables become data.** Move each file's pinned case table (inputs and expected outputs) to a JSON file under `tests/fixtures/tool_args/` (one per test file, named after it without `test_` and the number, such as `substrate_tools.json`), and load it in the test with `json.loads`. The tests keep every case id and every expected value. Each test file ends at or under its baseline, or under 500 where it has none.
2. **Full names.** The name check (`scripts/check_names.py` in substrate-ui, which checks both repositories) finds abbreviated names that cards 1-P3, 1-P4 and 2-R3 added. Rename each to the full word: `args` to `arguments`, `ctx` to `context`, `obj` to `value` or what it holds, `sid` to `session_id`, `env` to `environment`, `ARG` inside a constant to `ARGUMENT`. Only names declared in these files: `src/substrate/testing.py`, `tests/support/pause_resume.py`, `tests/kernel/robustness_topologies.py`, `tests/topologies/tool_loop/test_tool_args_substrate_tools_436.py`. A keyword argument that a product function names (for example a tool's `args=` parameter) keeps the product's name.

## files

The four test files above, their JSON fixtures under `tests/fixtures/tool_args/`, `src/substrate/testing.py`, `tests/support/pause_resume.py`, `tests/kernel/robustness_topologies.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-size-names -b card/size-names modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-size-names`. Run `uv sync --extra dev` there once. Commit on `card/size-names` and push it (`git push -u origin card/size-names`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

The two checks read both repositories as siblings, so run them from the substrate-ui worktree at `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` after pointing its sibling at your worktree is not possible; instead run them directly over your files: `python3 /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/scripts/check_file_size.py` and `python3 /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/scripts/check_names.py` read `../substrate` relative to substrate-ui, which is the main substrate worktree, not yours. So check your own files with the same rule by hand: `awk` the line counts at 100 columns (a line of n characters counts as ceil(n/100) lines, an empty line as one), and list declared names, until every file meets the table and no name in the list remains.

## the tests to run

`uv run pytest tests/topologies/tool_loop/test_tool_args_read_family_432.py tests/topologies/tool_loop/test_tool_args_rest_of_suite_433.py tests/topologies/tool_loop/test_tool_args_skill_and_runs_435.py tests/topologies/tool_loop/test_tool_args_substrate_tools_436.py tests/kernel tests/session/test_handoff_control_334.py -q` before (the count) and after. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The test command passes with the same count before and after. Each of the four test files meets its line limit. None of the listed abbreviations remains declared in the seven files.

## signal report

In your final message: each commit's hash, each command's exit code and count, and each file's line count at 100 columns after.
