---
id: 170
card: direction review 15, sprint 169's two checks read what is committed, not the working tree
status: closed
pass_kind: functional
---

# Sprint 170 — the package-name and string-load checks read the commit

## scope

`substrate/scripts/check_package_names.py` (`main`, near line 83) lists files with `git ls-files` but reads each with `Path(root, name).read_text`, and `substrate/scripts/check_string_loads.sh` greps the listed files on disk. In the pre-commit hook that is the working tree, not the commit: a staged violation whose file was changed back on disk passes, and a staged fix not yet on disk is refused. Plan section 7: checks search `git ls-files` output, never the working tree. Make both read the staged contents in the hook (the index, e.g. `git show :<path>` or `git grep --cached`) and the committed contents otherwise (in CI the checkout, where the two agree); keep each check's output and exit codes as they are. Correct `check_string_loads.sh`'s header comment, which says the check never reads the working tree.

## where to work

substrate branch `card/checks-read-staged` from `modular-refactor`, worktree `../card-checks-read-staged`; `uv sync --extra dev`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/checks-read-staged/`. Push; merge nothing until the branch's CI run is green. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Run checks without piping them. Do not touch branch `card/tool-names-full-words`. If a permission check refuses an action, stop and report it; try no other route. Stop within an hour.

## the tests to run

For each check, in this worktree and never committed: stage a violation, then restore the file on disk; the check run as the hook runs it exits 1 naming the file. Stage a clean file over a violation left on disk; it exits 0. Both checks on today's tree exit 0. The branch's CI run, read with `gh run view`. `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`, and substrate-ui's `check_names.py` and `check_e501_list.py --substrate <this worktree>`. Nothing else; never the full suite.

## signal report

The commit hash; the CI run id and its result per job; each command's exit code and last line.

## close

Closed 2026-12-12 on CI evidence. substrate `fde362b3`: `check_package_names.py` reads each tracked file through `git show :<path>` (`_indexed_source`), and `check_string_loads.sh` runs `git grep --cached`, so both read the index (the staged contents in the hook, the commit otherwise) and never the working tree; output and exit codes are unchanged, and the shell script's header now says what it reads. Proofs, never committed, in `src/substrate/__init__.py`: a staged violation with the disk restored made each check exit 1 naming the file; a clean index with a violation left on disk made each exit 0. Card-branch run 48999035071 and merged-branch run 48999928847 passed all six jobs.
