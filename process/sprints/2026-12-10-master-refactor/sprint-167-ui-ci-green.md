---
id: 167
card: direction review 11, substrate-ui's CI is green on modular-refactor
status: closed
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

## close

Closed 2026-12-12 on CI evidence. Commit `f054c669`. Ruff: `ruff.toml` `extend-exclude` gains `runs/**` (a bare `runs` would also have hidden `daemon/runs/`); the hook already passes `--force-exclude`, so tracked run output under `runs/` is skipped when named. Grounds: docs.astral.sh/ruff/settings (`extend-exclude`, `force-exclude`). Coverage: the drop from 82% (main run 48384946743) to 73% came from eleven check scripts added during the refactor at 0%, not from the daemon move (server.py and `daemon/` together: 83.3% of lines, against server.py's 80.8% before). `tests/test_check_baseline_gates.py` (19 tests, in-process, throwaway repositories) brings `source_files.py`, `check_file_size.py`, `check_private_imports.py` and `check_names.py` to 94-98%; the floor is unchanged. Proof: the merge's push run, 48977208284, passed every job (audit, secrets, web, server tests) with coverage at 77% against `fail-under=74`; the first green run on `modular-refactor` since 48764863859 on 2026-12-11. Still at 0%: `check_code_unchanged`, `check_e501_list`, `check_gate_index`, `check_layer_plan_rows`, `check_server_refs`, `check_shape`, `fold_entries`.
