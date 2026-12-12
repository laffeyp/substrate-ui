---
id: 136
card: disposition 3 item 4 and direction review 4 item 4, the E501 exemption list only shrinks
status: pending
pass_kind: functional
---

# Sprint 136 — the E501 exemption list can only shrink

## scope

Both repositories' `pyproject.toml` carry `[tool.ruff.lint.per-file-ignores]` entries exempting files from E501 (lines over 100 columns). Nothing stops the list growing. Add a check, in substrate-ui's `scripts/` beside `check_file_size.py` and built the same way (a committed baseline under `scripts/baselines/`, entries folded by `fold_entries.py`), that fails when either repository's list exempts a file the baseline does not, or when the total line count over 100 columns in an exempted file rises above its baseline. A file split into several takes its count with it: the new files' counts sum to no more than the old one's. Wire it into substrate-ui's pre-commit config beside the size check. Seed the baseline from today's two lists.

## where to work

substrate-ui branch `card/e501-list-shrinks` from `modular-refactor`, worktree `../card-e501-list-shrinks`, `node_modules` symlinked; the substrate sibling is read-only. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/e501-list-shrinks/`. Push; do not merge. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments beyond the script's module docstring. Stop within an hour. Leave no background job running.

## the tests to run

The new check run on today's tree (exit 0), run once with a file added to a list (exit 1), run once with a line over 100 columns added to an exempted file (exit 1); a test file for it beside the size check's test if one exists. Nothing else; never the full suite.

## signal report

The commit hash; each command's exit code and last line; the baseline's entry count per repository.
