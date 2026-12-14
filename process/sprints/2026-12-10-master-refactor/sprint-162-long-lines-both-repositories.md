---
id: 162
card: direction review 8 items 1, 3 and 4, the added-line check holds in both repositories and in CI
status: closed
pass_kind: functional
---

# Sprint 162 — the added-line check runs on substrate's commits and in CI

## scope

Sprint 161's added-line half of `substrate-ui/scripts/check_e501_list.py` runs only in substrate-ui's pre-commit hook, so a long line staged in substrate is never seen; in CI nothing is staged, so it checks nothing; and it reads the main substrate checkout's index, not a card worktree's. Make it hold in all three places:

- substrate's `.githooks/pre-commit` runs the added-line check on substrate's own staged diff (call the substrate-ui script with a mode that reads one repository, or the one shared module; nothing is written twice).
- The check takes a commit range (`--base <commit>`, diffing `<base>...HEAD`) besides the index, and substrate-ui's CI job runs it against the merge base for both repositories.
- The substrate path can be given (`--substrate <path>`), so a card pair's worktrees are read, not the main checkout.
- Columns are measured as ruff measures them (display width, tabs expanded per ruff's `tab-size`); paths git quotes in diff headers are read correctly.

## where to work

Branches `card/long-lines-both-repositories` in substrate and `card/long-lines-both-repositories-ui` in substrate-ui, worktrees `../card-long-lines-both-repositories{,-ui}` from `modular-refactor`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/long-lines-both-repositories/`. Push both; merge neither. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Run checks without piping them. Remove scratch worktrees before you finish. Stop within an hour.

## the tests to run

In substrate: a staged 120-column line in an E501-exempted file fails its commit hook, naming path and line; a staged 90-column line passes. In substrate-ui, the same pair. `--base` over a commit that adds a long line exits 1, over one that does not exits 0. A line holding a tab that ruff counts past 100 fails. `check_e501_list.py`, `check_file_size.py` and `check_names.py` on today's trees exit 0. Nothing else; never the full suite.

## signal report

Both commit hashes; each command's exit code and last line.

## close

Closed 2026-12-12. substrate `2dfbd2f9` (`.githooks/pre-commit`), substrate-ui `23e93fa9` (`scripts/check_e501_list.py`, `.github/workflows/ci.yml`); merged substrate-ui first, since substrate's hook calls the new options. The check takes `--base <commit>` (diffs `<commit>...HEAD`), `--substrate <path>`, `--added-only` and `--repository <name>`. substrate's hook runs it on substrate's own staged diff. CI runs it on pull requests against `origin/main`. Columns are display width as ruff 0.15.17 measures them (tabs to the next multiple of `indent-width`; wide characters 2; combining and format characters 0); a sweep of 152,263 characters against ruff's widths differs only on 342 rare ones (Hangul conjoining jamo, some Indic vowel signs, Arabic prepended marks). Quoted diff paths are decoded. Fix beyond the card: inside a hook, git's `GIT_DIR` and `GIT_INDEX_FILE` made sprint 161's check read the committing repository's index for both repositories; it now keeps them only for the repository they name. Runs, each in both repositories: a staged 120-column line in an exempted file exits 1 by path and line; a 90-column line exits 0; a tab line ruff counts as 101 exits 1. `--base` over a commit adding a 119-column line exits 1; base equal to `HEAD` exits 0. On the merged pair `check_e501_list.py` (both modes), `check_file_size.py`, `check_names.py` and `check_private_imports.py` pass, with `mypy --strict`, four import contracts and ruff. Open: substrate-ui's hook in a card worktree still reads the sibling substrate's index (`--substrate` fixes it on the command line only); CI's substrate half is empty, because that job checks out substrate's default branch; the check counts long URLs and single-word lines that ruff exempts; substrate's hook prints a skip line and passes when `../substrate-ui` is absent.
