---
id: 167
card: direction review 11, substrate-ui's CI is green on modular-refactor
status: pending
pass_kind: functional
---

# Sprint 167 — substrate-ui's CI passes on modular-refactor

## scope

Since sprint 166, CI pairs `modular-refactor` with substrate's branch of the same name. Run 48975773453 (`gh run view 48975773453 --log-failed`) still fails in two places:

- **`ruff-check` in the pre-commit list.** It flags 21 lines over 100 columns in `runs/packaged/sprint-722/{measure,threshold,threshold_latency}.py`, tracked run output from sprint 722. Locally `ruff check .` passes because `.gitignore` ignores `runs/packaged/sprint-*/`; pre-commit hands ruff the tracked files by name, so CI checks them. Plan section 7: build output under `runs/` cannot fail a check. Make ruff skip `runs/` for named files too (`extend-exclude` with `force-exclude`, from ruff's documentation, cited). Do not edit or delete the files.
- **The coverage floor** in `server tests`: 73% against `fail-under=74`. Find from the coverage report and the history which change lowered it (the refactor moved and deleted daemon and test code); restore coverage by testing what lost it, or, if code left substrate-ui and took covered lines with it, show that with the numbers. The floor is not lowered unless the measured cause is code that left, shown file by file.

The proof is a green run of `modular-refactor` after merge; on the card branch, CI pairs with substrate's `main`, so the card branch shows only that ruff skips `runs/` and that the coverage numbers move as claimed.

## where to work

substrate-ui branch `card/ui-ci-green` from `modular-refactor`, worktree `../card-ui-ci-green`, `node_modules` symlinked. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/ui-ci-green/`. Push; do not merge. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Edit no substrate file. Run locally only the tests of the code you change and the coverage report. If a permission check refuses an action, stop and report it; try no other route. Stop within an hour.

## signal report

The commit hash; the ruff page cited; ruff's result on `runs/packaged/sprint-722/` with the files named; the coverage numbers before and after, by file for any file that moved; each command's exit code.
