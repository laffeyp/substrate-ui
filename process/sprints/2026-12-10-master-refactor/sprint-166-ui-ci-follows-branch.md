---
id: 166
card: direction review 11, substrate-ui's CI checks out substrate's matching branch and keeps every push run
status: closed
pass_kind: functional
---

# Sprint 166 — substrate-ui's CI reads the substrate it is paired with

## scope

`substrate-ui/.github/workflows/ci.yml` checks out `laffeyp/substrate` (lines 62 and 112) with no `ref`, so on `modular-refactor` it pairs the branch's substrate-ui with substrate's default branch; every push run since 2026-12-11 10:41 UTC fails (`ModuleNotFoundError: No module named 'substrate.agents'`, ruff, gen-kinds, size, names, private imports, E501 on old paths). Make each substrate checkout take substrate's branch of the same name when it exists and the default branch otherwise. And `concurrency: group: ci-${{ github.ref }}` lets a queued push run be replaced by the next push's (sprint 164 stopped cancelling running ones only): give push runs a group per commit so every push runs, and keep pull requests grouped by ref. Read GitHub's documentation for `actions/checkout`'s `ref` and for `concurrency` (docs.github.com) before writing either; cite the pages in the commit message.

## where to work

substrate-ui branch `card/ui-ci-follows-branch` from `modular-refactor`, worktree `../card-ui-ci-follows-branch`, `node_modules` symlinked. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/ui-ci-follows-branch/`. Push; do not merge. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. If a permission check refuses an action, stop and report it; try no other route. Stop within an hour.

## the tests to run

Push the card branch and read its CI run with `gh`: show from the job log which substrate commit each checkout took (it takes substrate's default branch here, since substrate has no `card/ui-ci-follows-branch`), and name every step that still fails and why. Show the branch-matching expression on a sample `modular-refactor` event. `check_e501_list.py`, `check_file_size.py` and `check_names.py` exit 0. Nothing else; never the full suite.

## signal report

The commit hash; the documentation pages cited; the CI run id and each step's result; each command's exit code.

## close

Closed 2026-12-12 on CI evidence. Commit `0024a5c1`: each substrate checkout in `.github/workflows/ci.yml` takes substrate's branch of the same name when `git ls-remote` finds it, else the default branch; push runs get a concurrency group per commit, pull requests stay grouped by ref. Grounds: the `actions/checkout` README and `action.yml` (`ref`), docs.github.com workflow syntax (`concurrency`) and contexts. The card branch's own run, 48975478271, took substrate `main` as designed. The merge's push run, 48975773453, logged `substrate ref: modular-refactor` in both jobs; `secrets` and `audit` passed; in `web` every pre-commit hook passed except `ruff-check`, which flags 21 lines in the three tracked Python files under `runs/packaged/sprint-722/`; `server tests` collected and ran, failing only the coverage floor (73%, floor 74%). Both remaining failures go to sprint 167.
