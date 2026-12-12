---
id: 96
card: building blocks R5
status: closed
pass_kind: functional
---

# Sprint 96 — building blocks R5

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **R5. Defect: the container workspace hands unquoted paths to a shell.** Rewrite of `swebench/container.py:110` (`cat {relpath}`) and `121` (`mkdir -p $(dirname {relpath})`) to `shlex.quote`. A model-chosen path with a space or `;` runs as shell. Gate: a new test with a path containing `; touch x` reads nothing and creates no file.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-container-quotes-paths -b card/container-quotes-paths modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-container-quotes-paths`. Run `uv sync --extra dev` there once. Commit on `card/container-quotes-paths` and push it (`git push -u origin card/container-quotes-paths`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

the new test only, with `uv run pytest <that file> -q`.





Also run every test file that imports a module this card changes or creates, directly (master plan section 9 item 5): find them with `git grep -lE "(from|import) substrate\.<module path>" tests/` for each module, and run them together with `uv run pytest <files> -q`. Report the list.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md`'s home registry when the card merges. A module that hides no decision of its own and writes no state is reported as such: under principle 3 it belongs in its caller, and the report says so instead of keeping it.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.

## close

Closed 2026-12-11. Commit `3f3bac5d` and a rename (`ws` to `workspace` in the test): `read_file` and `write_file` in `assay/swebench_container.py` shell-quote the path, and the `$(dirname ...)` result is double-quoted too, since bash word-splits it otherwise. `tests/assay/test_container_workspace_quoting.py`: 4 tests, all failing on the old code, all passing now; a path with `; touch x` reads nothing and creates no file. The test was shown red against the old code in the same card rather than landing red first. Registry: `assay/swebench_container.py`, the container workspace; hides how the eval image runs and how paths reach its shell; writes the container. Checks pass on the merged tree.
