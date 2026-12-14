---
id: 161
card: direction review 7 item 2, a new line over 100 columns fails
status: closed
pass_kind: functional
---

# Sprint 161 — a line a commit adds over 100 columns fails

## scope

`scripts/check_e501_list.py` (sprint 136) stops the E501 exemption lists growing and holds each exempted file's count, but a new long line inside an exempted file passes as long as the file's count does not rise, and ruff does not flag it there. The project's rule is that a new line over 100 columns is fixed, never held. Add to `check_e501_list.py` a second check, run in the same pre-commit hook: the lines a commit adds (the staged diff against `HEAD`, in both repositories, Python files only) that run over 100 columns fail by path and line number, whether or not the file is exempted. Generated files and the frozen corpus stay excluded as the size check excludes them (master ruling 20). A test for the check beside it if the size check has one; otherwise run it against a staged long line and a staged short one.

## where to work

substrate-ui branch `card/added-long-lines` from `modular-refactor`, worktree `../card-added-long-lines`, `node_modules` symlinked; the substrate sibling is read-only. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/added-long-lines/`. Push; do not merge. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments beyond the module docstring's one added sentence. Run checks without piping them, so exit codes show. Stop within an hour. Remove any scratch worktree before you finish. Leave no background job running.

## the tests to run

The check on today's tree (exit 0); with a staged added line of 120 columns in an exempted file (exit 1, naming the path and line); with a staged added line of 90 columns (exit 0). Nothing else; never the full suite.

## signal report

The commit hash; each command's exit code and last line.

## close

Closed 2026-12-12. Commit `ac24d006`: `scripts/check_e501_list.py` also reads each repository's staged diff (Python files, generated and frozen paths excluded) and fails on any added line over 100 columns, by path and line, exempted file or not; it runs in the existing `e501-list` hook. Runs: today's tree exit 0; a staged 120-column line in the exempted `daemon/listeners.py` exit 1, naming `listeners.py:6`; a staged 90-column line exit 0. No test runs beyond these; `check_e501_list.py`, `check_file_size.py` and `check_names.py` pass on the merged tree.
