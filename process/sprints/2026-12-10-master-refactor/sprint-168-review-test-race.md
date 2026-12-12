---
id: 168
card: defect, substrate CI run 48978832205, a test that passes or fails by timing
status: pending
pass_kind: functional
---

# Sprint 168 — the two-reviews test passes every time

## scope

`substrate/tests/session/test_review_331.py::test_a_caller_starts_two_reviews_and_reads_both` failed on CI run 48978832205's ubuntu py3.12 job (`gh run view 48978832205 --log-failed` in substrate): the transcript lacked `[run r_c-defects (review) ended done: stub[0]:...` at the point the test reads it. The same commit passed on the other five jobs, and the card branch's run 48977974708 passed it on all six, so the outcome depends on timing. Diagnose from the code, never by bisecting: read the test, the review topology (`src/substrate/session/runs/review.py`) and how a run's end notice reaches the caller's transcript, and name the race with file and line. Fix where the race is: a test that reads before the notice can have arrived waits on the event that delivers it (never a sleep); a product that can drop or reorder the notice is fixed in the product, as a defect, with its test first. State whether it predates the refactor (git history of the file and `main`'s CI). Then run the test 50 times in a row on this machine; 50 of 50 pass.

## where to work

substrate branch `card/review-test-race` from `modular-refactor`, worktree `../card-review-test-race`; `uv sync --extra dev`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/review-test-race/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Run only this test file and the test files that import a module you change. If a permission check refuses an action, stop and report it; try no other route. Stop within an hour.

## signal report

The cause with file and line; whether it predates the refactor; the commit hash; the 50-run result; each command's exit code.
