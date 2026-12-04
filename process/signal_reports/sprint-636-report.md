# Signal Report: Sprint 636 (mutation testing for Python, by hand: mutmut)

## 1. Observed

### scope_confirmation

Add the Python half of `scripts/mutate_changed.sh`: list the Python modules changed against `origin/main`, mutate them with mutmut under the pytest suite through `uv run --project ../substrate --with mutmut==<pinned>`, with the configuration in a new `setup.cfg`. The card's trial file, `session_errors.py`, has no function, so it cannot yield mutants; the trial ran on `demo_topologies.py` instead (below).

### work_performed

- Read mutmut's README (github.com/boxed/mutmut, tag 3.10.0, identical to `main`), PyPI metadata (3.10.0, released 2026-12-02, `requires_python >=3.10`, classifiers 3.10 to 3.15, license BSD-3-Clause), the installed `mutmut/configuration.py`, and `mutmut run|results --help`. Pinned 3.10.0.
- Wrote `setup.cfg` (one section, `[mutmut]`, with a header comment on why the file exists) and extended `scripts/mutate_changed.sh` with the Python half (changed-file list, module patterns, run, results filtered to the selected modules, `mutmut show` for each survivor, the no-mutants case).
- Found by running, not from the docs, what the suite needs beside the mutated code, and what mutmut cannot do here (observations below); added `mutants/` to `.gitignore`; wrote the dependency record in `WORKING_AGREEMENT.md`.
- Ran the trial, reverted it, ran `npm run test:py` and the hooks.

### signal_trace

None; the card's `Emits` is empty.

### signal_trace_tags

None.

## 2. Expected

`Emits: None`. Expected: the script prints mutmut's results for the changed file; `setup.cfg` has one section; `npm run test:py` and the hooks exit 0.

## 3. Delta

### dual_contract_self_grade

**signal contract:** none declared, none fired. pass.

**artifact contract** (logs in `runs/packaged/sprint-636-20261204T003834/`):

- Trial, as the card writes it (`session_errors.py`): not possible. `mutmut run "session_errors*"` exits 1 with `AssertionError: Filtered for specific mutants, but nothing matches`, wall 205 s (`04-session-errors.log`); `session_errors.py.meta` holds no mutant. The file is string constants and one `from substrate_boundary import ... as ...`. Not met as written.
- Trial, adapted: `demo_topologies.py`, `ctx.counts("Stage1Done") >= 1` changed to `> 0` in `_paused_when` (uncommitted; copy in `demo_topologies.trial-edit.py`); `bash scripts/mutate_changed.sh`: exit 0, wall 30 s with the stats cached (`06-trial.log`). Result for `demo_topologies`: 28 killed, 40 survived, 7 no tests, 0 timeouts (score on the 68 mutants a test ran: 28 of 68, 41%). The same run listed the other files this branch changed against `origin/main` (`scripts/check_complexity.py`, `check_dead_code.py`, `gen_kinds.py`, `vulture_whitelist.py`): 675 mutants, all `no tests`. Reverted with `git checkout -- demo_topologies.py`; `git status` shows no modified Python file. pass, on a different file than the card names.
- `mutants/` is in `.gitignore`; `git status --short` in `../substrate` shows only `.coverage` and `coverage.xml`, untracked; `coverage.xml` was listed in `../substrate` before the first Python command, `.coverage` was first seen after the baseline `test:py` run and its origin was not established (no tracked file there changed). pass.
- `setup.cfg` has one section, `[mutmut]`: `grep -c '^\[' setup.cfg` is 1. pass.
- `npm run test:py`: exit 0, 481 passed, 5 skipped, 193 s (`07-test-py.log`; before the sprint's changes 481 passed, 5 skipped, 189 s, `00-test-py-before.log`). pass.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0, 13 hooks Passed, including `shellcheck` on the script (`08-precommit.log`). pass.

**overall:** pass, with three deviations: the trial file, `server.py` excluded from mutation, and the `scripts/` modules unreachable.

### blackboard_append

Not written (builder instruction). For the Supervisor: agent-resolved, `server.py` is not in `source_paths`; grounds: project, card 636 "no kernel file changes" and the sprint's own measurement; practice, mutmut README ("Mutmut will mutate only functions", mutants written into the mutated file; measured 7,376 lines to 1,017,532 lines, 50 MB). Revisit if mutmut gains function-level selection at generation time.

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals. Command sequence: baseline `test:py` (exit 0, 191 s); first `mutmut run` generated 12 files in 173 s and failed in the stats run on `ModuleNotFoundError: No module named 'signals_gen'` (exit 1, 480 s wall); second attempt, with `server.py` unmutated and `signals_gen.py`, `web/`, `electron/`, `harness/` copied, ran stats to completion and stopped at `session_errors*` matching nothing (exit 1, 205 s); the script run over the branch's changed files (exit 0, 202 s, all `no tests`); the trial (exit 0, 30 s); `test:py` (exit 0, 193 s); hooks (exit 0, 14 s).

**Observations.**

- `server.py` under mutmut 3 becomes 1,017,532 lines and 50,554,335 bytes (`mutants/server.py`), and importing it took about 150 s per process before the first test collected (`03-sandbox-pytest.log`: `1 error in 150.81s`). Disposition: resolved-here, by copying it unmutated; a changed `server.py` is reported and skipped by the script. This is the card's one named exception that the card did not foresee.
- `session_errors.py` has no function; mutmut 3 mutates function bodies only (its README: "If you want to mutate code outside of functions, you can try using mutmut 2"). Disposition: the script reports "mutmut found no mutants" and exits 0 for that case; the card's trial moved to `demo_topologies.py`.
- The tests load `scripts/*.py` by file path under the module name `check_complexity` (`importlib.util.spec_from_file_location`, `tests/test_check_complexity.py:17`), while mutmut names those mutants `scripts.check_complexity.*`. `mutants/mutmut-stats.json` maps tests to 10 functions only: 6 in `gen_demo_records`, 3 in `demo_topologies`, 1 in `substrate_boundary`. Every mutant in `scripts/` therefore reports `no tests` although `tests/test_check_complexity.py`, `test_check_dead_code.py` and others exercise them. Disposition: recorded in `WORKING_AGREEMENT.md`. The fix is a change to `tests/` (import by the `scripts.` name) and this card changes no source or test file; open, and the script's half for `scripts/` returns no information until it is done.
- Setup needed beyond the card's list, found by running: `signals_gen.py` (imported by `server.py`), `server.py` itself, `web/` (`tests/test_attachment_marks_452.py` reads `web/reveal/transcript/attachments.ts`), `electron/` (`main.ts`), `harness/` and `package.json`. `tests/`, `setup.cfg` and `uv.lock` are copied by default (`mutmut/configuration.py`, `also_copy`). `gen_demo_records.py` and `substrate_boundary.py` are in `source_paths` and not in `also_copy`, so they are mutated and importable.
- mutmut's stats run executes the whole suite once, about 200 s here, before any mutant; mutmut caches it (`mutants/mutmut-stats.json`) and re-runs it only when it detects a change, so the trial's 30 s is the cached cost. `mutmut run` also warns that 32 non-Python files changed since the last full run (`.github/workflows/ci.yml`, `package-lock.json`, and others) and keeps cached results (`on_dependency_change = "warn"`); a changed dependency is not re-tested without `rerun`.
- `mutmut results` with no argument prints every non-killed mutant of the whole `mutants/` directory (1,556 `not checked` lines in the first script run), so the script filters to the selected modules' names and counts by status.
- Three survivors in `demo_topologies.py` and what each shows:
  1. `_stage1`, `Stage1Done(value=1)` changed to `value=2`: the specs that use the demo topologies never read the first stage's value. The demo records are generated by the session fixture `_demo_records` (`tests/conftest.py`), so the topology runs, and no assertion constrains what it emits.
  2. `_paused_when`, `ctx.counts("Stage1Done") > 0 and ctx.counts("ApprovalGranted") == 0` changed to `or` (13 of the function's mutants survive): no test distinguishes the pause condition from a looser one; the pause and resume the tests check reach the same record either way.
  3. `resumable_topology`, `resume_condition="ApprovalGranted"` changed to `"approvalgranted"`, `"XXApprovalGrantedXX"`, `"APPROVALGRANTED"` and `None` (4 of 25 survivors in that function): the resume condition is a string no test compares to the event name `ApprovalGranted` that the resume `Trigger` subscribes to.
- The script handles the case in which mutmut finds nothing, prints counts, and exits 0; it was run in three states: branch-changed files only (exit 0), with the trial edit (exit 0), and `mutmut run "session_errors*"` directly (exit 1, the case the script's handler covers; the handler's `nothing matches` branch itself was not run through the script, because the branch's other changed files always match).

**Dispositions:** as above; the `scripts/` mapping gap is `deferred` with the revisit condition "when `tests/` import the script modules by their `scripts.` name".

### status_and_blockers

status: complete-partial; deferred: mutation of `scripts/*.py` and `server.py` returns no usable result (module-name mismatch in `tests/`; `server.py` size), re-visit when `tests/` import `scripts.<module>` or mutmut mutates a chosen function only.

### artifact_payloads

Created: `setup.cfg`, this report. Modified: `scripts/mutate_changed.sh`, `.gitignore`, `WORKING_AGREEMENT.md`.

Sources: https://github.com/boxed/mutmut and https://raw.githubusercontent.com/boxed/mutmut/3.10.0/README.rst ("Configuration", "also copy files", "Modifying pytest arguments", "Wildcards for testing mutants", "Process isolation", "Requirements": Linux, macOS and Windows); https://mutmut.readthedocs.io/en/latest/ (same text); https://pypi.org/pypi/mutmut/json (3.10.0, 2026-12-02, `requires_python >=3.10`, Python 3.14 classifier, `license_expression` BSD-3-Clause); pytest reads `setup.cfg` only for `[tool:pytest]` as the card states (not re-fetched; `pytest.ini` takes precedence in this repository, so `setup.cfg` is not consulted). The README names `source_paths`, `also_copy`, `pytest_add_cli_args`, `pytest_add_cli_args_test_selection` and `mutants_dir`; `pytest_add_cli_args*` were not needed.
