---
id: 165
card: direction review 11, substrate's CI is green on modular-refactor
status: pending
pass_kind: functional
---

# Sprint 165 — substrate's CI passes on modular-refactor

## scope

substrate's CI (`.github/workflows/`) runs the suite on ubuntu and macOS, Python 3.12 to 3.14. Every run on `modular-refactor` fails; the newest (`gh run list --branch modular-refactor --limit 1` in substrate) shows 20 failures on ubuntu and 1 on each macOS job, against 3 to 4 on `main`'s last run. The failures, from that run's `gh run view <id> --log-failed`:

- `tests/agents/tools/test_read_tool_arguments.py` (`read_image` in and outside a run, `fetch_url_image`) and `tests/agents/tool_loop/test_tool_output_caps.py::test_read_image_stores_pixels_in_blob_not_inline`: the image tools call `sips`, which ubuntu lacks.
- `tests/agents/tools/test_bash_environment.py::test_a_sessions_bash_gets_no_home` and `tests/agents/tools/test_tool_arguments_rest_of_suite.py::test_bash_pinned[...]`: `/bin/sh: Bad substitution` on ubuntu.
- `tests/language/test_language_producer_310.py::test_language_frame_stream_is_pinned`: `instrument_sha256` differs per platform.
- `tests/session/test_build_332.py`, `tests/session/test_run_session_329.py`.
- `tests/language/test_language_measures_304.py::test_diversity_agrees_with_lexicalrichness`: over pytest-timeout's 30 s on macOS.

For each: find from the code why it fails on that platform and whether it passed there before the refactor (compare with `main` at its last CI run and with git history; do not bisect). Fix the cause where the product or test is wrong. A test that needs a macOS-only tool is marked to skip where the tool is absent, if that is how it ran before the refactor; say which. A pinned fixture that varies by platform pins what does not vary. Nothing is listed as known failing. The proof is a green CI run of the card branch on every job: push the branch and read the run with `gh run watch` or `gh run view`.

## where to work

substrate branch `card/substrate-ci-green` from `modular-refactor`, worktree `../card-substrate-ci-green`; `uv sync --extra dev`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/substrate-ci-green/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Locally run only the failing test files; CI runs the rest. If a permission check refuses an action, stop and report it; try no other route. Remove scratch worktrees before you finish. Stop within two hours.

## signal report

For each failure: its cause with file and line, the fix, and whether it predates the refactor. The commit hashes; the green CI run's id and each job's result line.
