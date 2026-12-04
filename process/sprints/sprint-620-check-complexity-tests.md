# Sprint 620 — tests for `scripts/check_complexity.py`

```yaml
---
id: 620
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (follow-up to C1b and D1)
---
```

## scope

`scripts/check_complexity.py` (sprint 610) is a gate with no test of its own: its verdicts were checked once, by hand, with three plants. Sprint 617's changed-lines gate (diff-cover at 90% of changed Python lines) now fails the branch because the script's 82 changed lines are never run by the pytest suite. Write `tests/test_check_complexity.py` so the suite runs the script's logic and pins each verdict: a function over the limit and not in the baseline; a baselined function whose complexity rose; a stale entry (baselined function gone or now at or under the limit); `pruned` dropping stale entries and lowering, never adding or raising; `qualified_names` giving `Class.method` and `outer.inner`; and `main` exiting 0 on a clean comparison and 1 on each failure, with ruff's output supplied by the test rather than by running ruff. Verifiable property: the new tests pass; diff-cover over the branch reports the script's changed lines covered at 90% or more; a planted bug in the script's comparison (for example `>` changed to `>=` in `failures`) makes a test fail.

**Verify first:** pytest's documentation for `monkeypatch` and `tmp_path` (docs.pytest.org); how `tests/` already imports scripts from `scripts/` (read `tests/test_read_trace.py` and `tests/conftest.py`). Cite them.

## prerequisites

- 610, 617 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `scripts/check_complexity.py` — read in full.
- `tests/test_read_trace.py` — read in full, the model for testing a script in `scripts/`.
- `tests/conftest.py`.
- `.coveragerc` — what coverage measures.
- `process/signal_reports/sprint-617-report.md` — the diff-cover failure and its command.

## signal contract

### Emits

None.

### Consumes

- `scripts/check_complexity.py`.

### Invariants

- `scripts/check_complexity.py` is not changed, except a change the tests show is a bug, reported line by line (if none, the file is unchanged).
- The tests run no subprocess and no network; ruff's JSON is a fixture inside the test.
- The suite's other results are unchanged (445 passed, 5 skipped before; the new tests add to `passed`).

## artifact contract

### Files created

- `tests/test_check_complexity.py`.
- `process/signal_reports/sprint-620-report.md`.

### Files modified

- None (unless a bug is found, see Invariants).

### Content assertions

- The test file has at least one test per verdict named in the scope.

### Command exit codes

Logs to `runs/packaged/sprint-620-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- `npm run test:py` returns 0; the summary shows the new tests passed.
- The coverage run, `coverage xml` and diff-cover, as sprint 617's CI steps run them (from `../substrate`, with `--rcfile=../substrate-ui/.coveragerc`), return 0; diff-cover's line for `scripts/check_complexity.py` reads 90% or more.
- Plant: change `number > baseline[(path, name)]` to `number >= baseline[(path, name)]` in `failures`; the new tests return non-zero; revert (`git diff scripts/check_complexity.py` empty).
- `uvx pre-commit@4.7.0 run --all-files` returns 0 (ruff and format on the new test file included). If your session's permission settings deny it, report it as not run.

## observation contract

### Input fixtures

- Fixtures inside the test: a small baseline and a ruff JSON list.

### Expected log substrings

- pytest's `passed` count up by the number of new tests; diff-cover's `scripts/check_complexity.py` line at or above 90%.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

The complexity gate's own verdicts are pinned by tests, and the changed-lines gate passes on the branch.

## notes

- Do not commit or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the script, a model test and the coverage config.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one new file; one concept.
