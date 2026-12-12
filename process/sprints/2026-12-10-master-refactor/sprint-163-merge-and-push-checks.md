---
id: 163
card: direction review 9 items 1 to 3, the added-line check covers merges and pushes
status: pending
pass_kind: functional
---

# Sprint 163 — the added-line check covers merge commits and pushes

## scope

Three gaps in the check sprints 161 and 162 built:

- **CI.** `substrate-ui/.github/workflows/ci.yml:132` runs the added-line step only on `pull_request`, against `origin/main`. The refactor's cards land by push to `modular-refactor`, so the step checks none of them. Run it on `push` too, with `--base` the push's `github.event.before` (on a new branch, where `before` is all zeros, against the default branch's merge base).
- **Merge commits.** `git merge` runs the `pre-merge-commit` hook, not `pre-commit` (git 2.50 ships `pre-merge-commit.sample`), and neither `substrate/.githooks/` nor `substrate-ui/.githooks/` has one. Add a `pre-merge-commit` hook in each that runs that repository's `pre-commit`.
- **The docstring.** `scripts/check_e501_list.py` lines 8-9 break short at "and on a baseline whose"; disposition 7-8 said it is fixed when the file is next edited.

## where to work

Branches `card/merge-and-push-checks` in substrate and `card/merge-and-push-checks-ui` in substrate-ui, worktrees `../card-merge-and-push-checks{,-ui}` from `modular-refactor`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/merge-and-push-checks/`. Push both; merge neither. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Run checks without piping them. Do not touch substrate's branch `card/tool-names-full-words`. If a permission check refuses an action, stop and report it; try no other route. Remove scratch worktrees before you finish. Stop within an hour.

## the tests to run

In a scratch clone of each repository: a merge (without `--no-verify`) of a branch that adds a 120-column line fails in the new hook, naming path and line; a merge of a branch that adds a 90-column line succeeds. The workflow file parses (`uvx pre-commit@4.7.0 run check-yaml --files .github/workflows/ci.yml` or an equivalent YAML parse) and the push step's `--base` expression is shown on a sample event payload. `check_e501_list.py`, `check_file_size.py` and `check_names.py` on today's trees exit 0. Nothing else; never the full suite.

## signal report

Both commit hashes; each command's exit code and last line.
