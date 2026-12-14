# Build handoff correction report

Status: both sequential bounded cards implemented and focused validation passed. No project commit, merge, provider retry, automatic commit, cleanup of user work, vocabulary change, or source edit outside the four authorized files. Hidden mounted acceptance and global metadata remain supervisor-owned.

## Changes

First card: `topologies/session/run_report.py` and `tests/orchestration/session/test_defect_run_report_git_failure.py`.

`RunSpec.expected_branch` and the corresponding keyword-only `write_report` argument default to None (`run_report.py:32-36,67-74`). `compose_run` propagates the explicit policy (`:108-118`). A replied build reports failed when its worktree is dirty or its checked-out branch differs from the expected branch (`:89-98`). Git inspection failure downgrades otherwise done reports to failed (`:84-88`). Existing reply text is retained with explicit diagnostics; observed paths and commits remain unchanged. Interrupted stays stopped and model-error stays failed.

Compatibility decision required by the card: genuine git inspection failures now fail generic/review reports as well as builds. Detached, readable, read-only reviews remain done. Existing git-failure tests retained all assertions and gained outcome assertions; no assertion was weakened. Clean no-op builds stay done with empty commits. No task-quality or free-text claim grading was introduced.

Second card: `topologies/session/session_runs/build.py` and `tests/orchestration/session_runs/test_build.py`.

Builds opt into verification with their already-computed branch. The existing first-message instruction to commit on that branch is preserved and now explicitly requires keeping it checked out and leaving the working tree clean. Six deterministic runtime cases cover uncommitted-only edits, committed-plus-dirty edits, clean commits, clean no-op, wrong branch, and detached HEAD. They assert stored ReportWritten, RunTable caller envelope, listing outcome, report sequence, actual files/commits, and preservation of dirty work. Failed handoffs do not offer merge guidance.

## Commands and results

All pytest commands used the staging UI's `.venv` via `uv run --project .`, with environment `SUBSTRATE_TEST_SHOW_WINDOWS=0 SUBSTRATE_TEST_DESKTOP=0 SUBSTRATE_UI_DEBUG=0`. No existing app was stopped or displayed.

| Command | Exit | Result |
| --- | --- | --- |
| `uv run --project . pytest -q tests/orchestration/session/test_defect_run_report_git_failure.py` | 0 | 18 passed in 2.34s; first card completed before second-card edits |
| `uv run --project . pytest -q tests/orchestration/session_runs/test_build.py tests/orchestration/session_runs/test_run_session.py tests/orchestration/session_runs/test_review.py tests/orchestration/session_runs/test_callers_hold.py tests/orchestration/session/test_defect_run_report_git_failure.py` | 0 | 42 passed in 9.10s |
| `uv run --project . ruff check topologies/session/run_report.py topologies/session/session_runs/build.py tests/orchestration/session/test_defect_run_report_git_failure.py tests/orchestration/session_runs/test_build.py` | 0 | All checks passed |
| `uv run --project . pytest -q tests/orchestration/session_runs/test_build.py` | 0 | 9 passed in 3.08s, after explicit clean-handoff prompt/assertions were added |
| `git diff --check -- topologies/session/run_report.py topologies/session/session_runs/build.py tests/orchestration/session/test_defect_run_report_git_failure.py tests/orchestration/session_runs/test_build.py` | 0 | No whitespace errors |

Ruff format ran only on the four authorized files, exit 0. Source inspection and focused diff checks exited 0. No validation command failed during implementation.

## Signal trace and observation contract

The deterministic Runtime tests exercised the actual report producer and RunTable callback. The test run produced and inspected temporary runtime records; these are test emissions, not live-provider acceptance. The six observed report/caller results were:

| Runtime fixture | ReportWritten | Caller TopologyRunEnded/listing | Files | Commits |
| --- | --- | --- | --- | --- |
| Uncommitted b.txt | failed | failed | b.txt | 0 |
| Commit b.txt, then dirty edit | failed | failed | b.txt | 1 |
| Clean committed b.txt | done | done | b.txt | 1 |
| Clean no-op | done | done | none | 0 |
| Checkout other branch | failed | failed | none | 0 |
| Detach HEAD | failed | failed | none | 0 |

Mechanical sequence narration: the worker returns from its turn; ReportWritten records the observed files, commits, branch, and verified handoff outcome; report publication finalises its run session; the caller's drained TopologyRunEnded contains that same report and outcome; subsequent drain produces no second end notification. Current source has TopologyRunEnded and kernel RunFinalised, not a separate bare RunEnded event.

Both dirty runtime fixtures retained `b.txt` with exactly `pending\n` and nonempty porcelain status after reporting failure. Unit cases additionally exercised staged, unstaged, and untracked files; invalid-base inspection failure; readable clean no-op; detached review; and interruption/model-error with dirty or missing worktrees. Existing Unicode, rename, missing-worktree, review, caller-stop, and model-error tests all passed.

## Rubber Duck pass

- Payload anomaly, resolved here: dirty work previously accompanied done even with no commits or only a partial committed handoff. It now accompanies failed with an explicit diagnostic; actual work is preserved.
- Payload anomaly, resolved here: git inspection failure previously allowed done. It now downgrades done to failed without changing stopped semantics.
- Missing pair/order violation: none in the exercised contracts; stored report and caller report sequence/outcome agree, and notification is drained once.
- Vocabulary gap: none; existing failed/stopped/done values and reply diagnostics suffice. No new signal tags or schemas.
- Timing surprise/tone trace: none observed in this scoped validation.

The correction verifies a readable clean branch handoff, not whether arbitrary task requirements or claimed tests are true. Ignored files remain outside Git's normal porcelain status. The original cloud-model failure evidence is retained; provider success is still a separate acceptance concern.
