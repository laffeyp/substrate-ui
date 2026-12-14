# Build report correctness review

Status: read-only diagnosis complete. No source edits, commits, merges, vocabulary changes, or app interaction. Sources inspected in `worktrees/modular-refactor/refactor-staging/substrate-ui`; this report is the card's authorized artifact beside the card.

## Finding

The supplied `R3-064/live-model-commit-evidence.json` records a reply claiming a commit, but reports `commits: []`, changed files `text.py` and `test_text.py`, and `outcome: done`. Current code deterministically permits this contradiction. It does not verify the build's branch handoff. Changing providers does not fix it; the successful Codex gate exercises a compliant worker, not enforcement against a noncompliant worker.

## Derivation and current contracts

- `topologies/session/session_runs/build.py:59-62` explicitly tells the worker to commit on its designated branch. `:97-100` captures the initial HEAD; `:117` passes only worktree, base, and prompt to `RunSpec`.
- `topologies/session/run_report.py:24-28` maps `replied` to `done`, `model_error` to `failed`, and `interrupted` to `stopped`. `:66-85` obtains branch, committed paths (`git diff base..HEAD`), dirty paths (`git status --porcelain -z`), and commits (`git log base..HEAD`). It combines committed and dirty paths in the same `files` list. Git failures append a note to the reply but do not change outcome. The last model reply is preserved, not verified.
- `run_report.py:89-101` produces one `ReportWritten` on `Returned`. `topologies/session/termination.py:29-33` finalises a run session on either `ReportWritten` or `SessionEnded`, irrespective of report outcome. Runtime finalisation means execution ended; it does not mean the card or handoff succeeded.
- The current application event is `TopologyRunEnded`, not a bare `RunEnded`: `topologies/session/events.py:197-217` defines the report and caller envelope. `session_runs/run_table.py:272-301` reads the latest report and copies its outcome. With no report, caller-stop yields `stopped`; otherwise the outcome is `failed`. `:242-258` exposes this same result in listing; `:261-270` drains it once. No independent verification occurs here.
- The installed UI environment's kernel lifecycle event is `RunFinalised` (`.venv/lib/python3.14/site-packages/substrate/runtime/lifecycle_events.py:203`), not `RunEnded`. It is distinct from application `TopologyRunEnded` and from report correctness.
- `topologies/session/prompts/notices.py:43-53` presents an ended-done build and recommends inspecting/reviewing/merging its branch. For dirty uncommitted work, that branch does not contain the reported edits.
- Reviews deliberately use detached, read-only worktrees with base equal to HEAD (`session_runs/review.py:133-140`). `tests/orchestration/session_runs/test_review.py:102-117` expects `done`, empty files, and no branch. A universal nonempty-commits requirement would break this valid contract.
- Clean no-op runs currently return `done`, empty files, and empty commits. The inspected scoped tests do not explicitly require every build to create a commit; the implementation and “nothing grades it” docstrings in `run_report.py` and `test_build.py` establish execution reporting, not semantic task grading. Preserve valid clean no-ops. An empty commit must not become a success prerequisite.
- `test_run_session.py` covers model-error failure and interrupted stopped; `test_callers_hold.py:98-109` covers caller-stop. These outcomes must survive handoff checks. `test_defect_run_report_git_failure.py` asserts readable diagnostics and path handling, but does not assert failure outcome for unreadable git state.

## Minimal bounded correction

Add explicit build handoff verification, without NLP claim parsing or new event fields/tags. Use an optional `expected_branch: str | None = None` on the internal `RunSpec` and `write_report`, propagated by `compose_run`. `start_build` supplies its already computed branch; review and generic callers retain the default.

For a build whose return reason is `replied`, downgrade to existing `RunOutcome.FAILED` when git inspection fails, porcelain status contains uncommitted entries, or the actual branch differs from the expected branch (including detached HEAD). Append a precise diagnostic to the preserved model reply: the handoff could not be verified, with the dirty paths or branch discrepancy. Preserve actual observed files/commits, including partial work. Do not auto-commit or merge.

Allow `done` for a readable, clean expected branch, including zero commits and zero changed files. A clean no-op can be legitimate; task completion remains for caller acceptance. Dirty state must fail even when one or more commits exist, because those commits can omit the worker's final edits. Only downgrade an otherwise `done` build: interrupted stays `stopped`, model error stays `failed`, and existing caller-stop precedence remains unchanged.

This closes the observed false-positive and adjacent partial-commit case. It verifies handoff availability, not task semantics or test claims. A model that does nothing and falsely claims success on a clean branch still requires task-specific acceptance. Adding arbitrary task grading, retry policy, or checking free-text commit claims would exceed this bounded correction.

Two implementation cards keep the two-file discipline:

1. `topologies/session/run_report.py` plus a focused new report-policy test file: introduce and propagate the optional expected branch; enforce the above downgrade and diagnostic rules; preserve generic and review behavior. No external event schema change.
2. `topologies/session/session_runs/build.py` plus `tests/orchestration/session_runs/test_build.py`: supply expected branch and exercise deterministic dirty-write-without-commit and successful clean-commit runs through the actual topology and RunTable. Assert both stored report and caller/listing outcomes, so no consumer-only masking can pass.

## Model-independent validation

Ran in the staging UI with `SUBSTRATE_TEST_SHOW_WINDOWS=0 SUBSTRATE_TEST_DESKTOP=0 SUBSTRATE_UI_DEBUG=0`, using its own environment through `uv run --project .`.

Command: `uv run --project . pytest -q tests/orchestration/session_runs/test_build.py tests/orchestration/session_runs/test_run_session.py tests/orchestration/session_runs/test_review.py tests/orchestration/session_runs/test_callers_hold.py tests/orchestration/session/test_defect_run_report_git_failure.py`.

Exit 0: `24 passed in 5.93s`. These are baseline passes, not proof the proposed fix exists.

Command: `uv run --project . python -` with a temporary git repository, initial committed `text.py`, direct calls to `write_report`, an unstaged edit, a committed edit, a second unstaged edit, and a nonexistent worktree path. Exit 0. Observed:

| Fixture | Current result | Required build-policy result |
| --- | --- | --- |
| Clean no-op | done, no files/commits | done |
| Dirty edit, zero commits | done, text.py, no commits | failed with diagnostic |
| Clean committed edit | done, text.py, one commit | done |
| Dirty edit after one commit | done, text.py, one commit | failed with diagnostic |
| Interrupted dirty work | stopped | stopped |
| Missing worktree, replied | done, git-error reply | failed with diagnostic |

The reproduction created commits only inside an automatically removed temporary repository; no project source was edited. Additional proposed tests: staged and untracked changes; expected-branch mismatch and detached build; invalid base/git failure; identical dirty states under model-error/interrupted; default detached review remains done; deterministic full build with false-success reply confirms caller receives failed and no merge guidance. Existing rename and Unicode path tests must remain intact. No provider call is needed.

Read/search commands returned exit 0 except exploratory searches for absent `topologies/session/structure`, an absent `producers/*.py` glob, old installed `kernel` paths, and literal `RunEnded` (no matching current event); subsequent direct source inspection resolved those paths. These were navigation misses, not test failures.

## Signal trace and Rubber Duck pass

No production runtime emission is claimed for this read-only task. The following is source-derived narration, not a new captured run:

1. `Returned(reason=replied)` says the worker turn replied.
2. `ReportWritten(outcome=done, commits=[])` currently reports that return mapping and git observations; it does not assert a validated commit or task acceptance.
3. Run termination matches the report event and finalises execution.
4. Caller `TopologyRunEnded(outcome=done)` copies the report and makes it available to the caller once.

Payload anomaly: a commit-claiming reply and dirty files coexist with empty commits and done outcome. Disposition: recorded here; resolve with the two bounded cards above.

Vocabulary gap: none required for this correction; existing failed outcome and reply diagnostics suffice. Missing pair/order/timing/tone anomalies: none established by this scoped diagnosis. Mounted acceptance remains the supervisor's responsibility.
