# SIGNAL_REPORT — Sprint 620

Logs: `runs/packaged/sprint-620-20261203T2330/` (git-ignored by `runs/packaged/sprint-*/`), `00`-`09`. Logs `01`-`02`, `04`-`09` end `exit=<n>`; log `03` does not (below).

## 1. Observed

### scope_confirmation

> `scripts/check_complexity.py` had no test, so the changed-lines gate (sprint 617) failed the branch on its 82 lines. `tests/test_check_complexity.py` now runs the script's logic and pins each verdict (not in baseline, rose, stale, equal-or-lower passes, `pruned`, `qualified_names`, `main` exit 0 and 1, `--prune`), with ruff's output a fixture. No commit, no push, no BLACKBOARD edit; the script is unchanged.

### work_performed

- Read the card, `scripts/check_complexity.py`, `tests/test_read_trace.py`, `tests/conftest.py`, `.coveragerc`, `process/signal_reports/sprint-617-report.md`.
- Wrote `tests/test_check_complexity.py` (17 tests). It loads the script with `importlib.util.spec_from_file_location`, as `test_read_trace.py` does for `read_trace.py`.
- Ran the card's commands and the plant; reverted the plant.

### signal_trace

None (`Emits` empty).

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- pytest `monkeypatch`, https://docs.pytest.org/en/stable/how-to/monkeypatch.html: "monkeypatch.setattr(obj, name, value, raising=True)"; all modifications are undone after the test. Used to point the script's `ROOT` and `BASELINE` at a temporary directory, to replace `run_ruff`, and to replace `subprocess.run` with a fake.
- pytest `tmp_path`, https://docs.pytest.org/en/stable/how-to/tmp_path.html: "the tmp_path fixture which will provide a temporary directory unique to each test function. tmp_path is a pathlib.Path object". Used as the repository root of the `repo` fixture.
- Import pattern: `tests/test_read_trace.py` lines 15-20 (`spec_from_file_location`, `module_from_spec`, `exec_module`); `tests/conftest.py` puts `scripts/` on `sys.path` too, but the spec loader gives the module a name of the test's choosing.

### Tests added (17, all in `tests/test_check_complexity.py`)

| Verdict | Tests |
| --- | --- |
| `qualified_names` | `Class.method`, `Class.Nested.far` (async), `outer.inner`, plain function |
| `failures` | not in baseline; baselined function whose number rose; at-or-below number passes (equal and simpler); stale entry prints `path:0 ... (stale)`; sorted order, findings before stale |
| `pruned` | drops stale, lowers, never adds, never raises |
| baseline file | `load_baseline` empty without a file; `write_baseline` round-trip, sorted, trailing newline, `limit` 10 |
| `current_findings` | qualifies by line, keeps ruff's name when no `def` is on the line, skips non-C901 codes; unrecognised message exits naming it |
| `run_ruff` | command carries `--select C901`, the limit config, `--exit-zero`, the modules then `scripts/*.py` sorted; ruff failing exits `check_complexity: ruff exited 2: boom` |
| `main` | 0 on a clean comparison; 1 printing each failure line; no write without `--prune`; `--prune` writes the first baseline from every finding; `--prune` lowers and drops, adds nothing, and still exits 1 for the new over-limit function |

No subprocess runs: `run_ruff`'s two paths are tested with `subprocess.run` replaced by a fake that returns canned output; the other tests replace `run_ruff`.

### What did not hold as the card wrote it

- Nothing in the card failed. Two of my own mistakes were fixed in the test file: a wrong expected sort order (the key `("a.py", "Box.method")` sorts before `("a.py", "big")` because uppercase precedes lowercase; the script was right) and a wrong line number in a fixture docstring.
- Log `03` (`coverage run`) has an empty `exit=`: zsh has no `PIPESTATUS`. Its summary line reads `462 passed, 5 skipped in 191.51s`, no failures, and the `coverage report` and `coverage xml` that read its data exited 0. The later commands ran under `bash -c 'set -o pipefail'`.
- `uvx pre-commit@4.7.0 run --all-files` checks tracked files only, so the untracked test file was not in its run; `ruff check` and `ruff format --check` ran on it directly (log `09`, both exit 0).

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `tests/test_check_complexity.py` exists, 17 tests, one or more per verdict named in the scope. [pass]
- `scripts/check_complexity.py` unchanged: `git diff scripts/check_complexity.py` empty after the plant. [pass]
- Tests run no subprocess and no network. [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `00`, `01` | `pytest tests/test_check_complexity.py` (without and with conftest) | exit 0; `17 passed` |
| `02` | `npm run test:py` | exit 0; `462 passed, 5 skipped in 190.13s` (445 before, +17) [pass] |
| `03`-`05` | `coverage run`, `coverage report --precision=3`, `coverage xml`, from `../substrate` with `--rcfile=../substrate-ui/.coveragerc` | 462 passed, 5 skipped; report exit 0, TOTAL 76.127% (was 74.415%; `fail_under` 74 holds); xml exit 0 [pass] |
| `06` | `uvx diff-cover@12.0.0 ../substrate/coverage.xml --compare-branch=origin/main --fail-under=90` | exit 0; `scripts/check_complexity.py (98.8%): Missing lines 173`; `Total: 82 lines, Missing: 1 line, Coverage: 98%` [pass] |
| `07` | plant: `>` to `>=` in `failures` | exit 1; `3 failed, 14 passed`: `test_a_baselined_function_at_or_below_its_number_passes`, `test_main_exits_0_when_findings_match_the_baseline`, `test_main_prune_writes_the_first_baseline_from_every_finding`; reverted, `git diff scripts/check_complexity.py` empty [pass] |
| `08` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 11 hooks passed [pass] |
| `09` | `ruff check` and `ruff format --check` on the test file | both exit 0 [pass] |

The one uncovered changed line is 173, `sys.exit(main(sys.argv[1:]))` under `if __name__ == "__main__"`.

Plant refusal line: `FAILED tests/test_check_complexity.py::test_a_baselined_function_at_or_below_its_number_passes`.

**overall:** pass.

### blackboard_append

Not written (the card forbids editing BLACKBOARD). Proposed:

```
- **2026-12-03 built** — Sprint 620 (check_complexity tests) closed. Files authored: tests/test_check_complexity.py, process/signal_reports/sprint-620-report.md. Dual contract: pass. diff-cover reads 98.8% on scripts/check_complexity.py; total Python coverage 76.127%.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the signal trace is empty by contract.

**Observations:**

- Vocabulary gap, missing pair, payload anomaly: none.
- Timing: full suite 190.13 s (`02`), 191.51 s under coverage (`03`).
- Other: the `.coveragerc` `fail_under` of 74 could now be raised (measured 76.127%); no card asks for it, so it is unchanged.

**Dispositions:** the `fail_under` observation is `deferred`; re-visit when the Supervisor next edits `.coveragerc`.

### status_and_blockers

`status: complete`

### artifact_payloads

Files created: `tests/test_check_complexity.py`, `process/signal_reports/sprint-620-report.md`. No tracked file changed. The contents are on disk at those paths.
