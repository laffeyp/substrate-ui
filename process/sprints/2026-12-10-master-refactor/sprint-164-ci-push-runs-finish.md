---
id: 164
card: direction review 10, a push's CI run is not cancelled by the next push
status: closed
pass_kind: functional
---

# Sprint 164 — every push's CI run finishes

## scope

`substrate-ui/.github/workflows/ci.yml:17-19` sets `concurrency: group: ci-${{ github.ref }}` with `cancel-in-progress: true`. A second push to a branch cancels the first push's run, and sprint 163's added-line step checks only `github.event.before...HEAD`, so the first push's commits are never checked by CI. The supervisor pushes a merge and then a sprint close about 22 seconds apart, so this happens on most card merges. Keep cancelling superseded runs for pull requests, where the newest head carries every commit, and stop cancelling for pushes. Read GitHub's documentation for `concurrency` and `cancel-in-progress` (docs.github.com) before writing the expression; cite the page in the commit message, not from memory. Change nothing else in the workflow.

## where to work

substrate-ui branch `card/ci-push-runs-finish` from `modular-refactor`, worktree `../card-ci-push-runs-finish`, `node_modules` symlinked. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/ci-push-runs-finish/`. Push; do not merge. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Run checks without piping them. If a permission check refuses an action, stop and report it; try no other route. Remove scratch worktrees before you finish. Stop within half an hour.

## the tests to run

The workflow parses; the `cancel-in-progress` expression evaluates true on a sample `pull_request` event and false on a sample `push` event (show how). `check_e501_list.py`, `check_file_size.py` and `check_names.py` exit 0. Nothing else; never the full suite.

## signal report

The commit hash; the documentation page cited; each command's exit code and last line.

## close

Closed 2026-12-12. Commit `a6698274`: `.github/workflows/ci.yml` line 19 is `cancel-in-progress: ${{ github.event_name == 'pull_request' }}`, so a newer push no longer cancels an earlier push's run and every push's added-line step finishes; superseded pull-request runs still cancel. Grounds: docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax, `concurrency`, which allows `cancel-in-progress` as an expression and gives `${{ !contains(github.ref, 'release/')}}` (the same `github` context). Runs: the workflow parses; the expression gives true for a sample `pull_request` event and false for `push`; `check_e501_list.py`, `check_file_size.py` and `check_names.py` exit 0. GitHub's own expression engine was not run here. Checks pass on the merged tree.
