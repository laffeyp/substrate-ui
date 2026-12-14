---
id: 168
card: defect, substrate CI run 48978832205, a test that passes or fails by timing
status: closed
pass_kind: functional
---

# Sprint 168 — the two-reviews test passes every time

## scope

`substrate/tests/session/test_review_331.py::test_a_caller_starts_two_reviews_and_reads_both` failed on CI run 48978832205's ubuntu py3.12 job (`gh run view 48978832205 --log-failed` in substrate): the transcript lacked `[run r_c-defects (review) ended done: stub[0]:...` at the point the test reads it. The same commit passed on the other five jobs, and the card branch's run 48977974708 passed it on all six, so the outcome depends on timing. Diagnose from the code, never by bisecting: read the test, the review topology (`src/substrate/session/runs/review.py`) and how a run's end notice reaches the caller's transcript, and name the race with file and line. Fix where the race is: a test that reads before the notice can have arrived waits on the event that delivers it (never a sleep); a product that can drop or reorder the notice is fixed in the product, as a defect, with its test first. State whether it predates the refactor (git history of the file and `main`'s CI). Then run the test 50 times in a row on this machine; 50 of 50 pass.

## where to work

substrate branch `card/review-test-race` from `modular-refactor`, worktree `../card-review-test-race`; `uv sync --extra dev`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/review-test-race/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Run only this test file and the test files that import a module you change. If a permission check refuses an action, stop and report it; try no other route. Stop within an hour.

## signal report

The cause with file and line; whether it predates the refactor; the commit hash; the 50-run result; each command's exit code.

## close

Closed 2026-12-12 on CI evidence. substrate `70e342cd` (fix and test), `194df0ac` (move). Cause: `session/topology.py` drained each ended run once and put its notice in one prompt only, and `TopologyRunEnded` was missing from `TURN_EVENT_KINDS` (`session/transcript.py`), so later prompts rebuilt from the record never showed it; a review that ended before the caller's next model step was lost to the turn after. Predates the refactor (`b2a7e2aa`, 2026-12-04). Fix: the transcript renders an ended run from the record, as it already rendered an ended background task. The new case reproduced CI's assertion before the fix; 50 of 50 runs passed after it; the 104 importing test files pass. To keep `transcript.py` at its 591-line baseline the notices moved to `session/notices.py` (a move inside a defect card; recorded in disposition 7-8 item 13); `session/topology.py` fell from 2,023 lines to 1,971, and its baseline from 2,031 to 1,972. Run 48980273126 on `modular-refactor` passed all six jobs.
