# SIGNAL_REPORT — Sprint 617

Logs: `runs/packaged/sprint-617-20261203T2215/` (git-ignored by `runs/packaged/sprint-*/`), `01`–`10`, each ending `exit=<n>`. Every command ran from the directory the CI step uses: `../substrate` for the three `coverage` commands, `substrate-ui` for diff-cover.

## 1. Observed

### scope_confirmation

> The `server-tests` job now runs pytest under coverage.py with branch measurement, fails below a floor (`fail_under = 74`, today's 74.415% rounded down), and runs diff-cover over the XML and the diff against `origin/main`, failing under 90% of changed Python lines. No commit, no push, no BLACKBOARD edit.

### work_performed

- Read the card, the plan (Wave D, D1), `ci.yml`, `tests/conftest.py`, `package.json` (`test:py`) and `WORKING_AGREEMENT.md` "Dependency policy"; read the documentation below.
- Wrote `.coveragerc` (`branch = True`; `source` = `../substrate-ui` and `../substrate-ui/scripts`; `omit` of `tests/`, `_deprecated/`, `node_modules/`; `fail_under = 74`).
- Edited `ci.yml` `server-tests`: `fetch-depth: 0` on the substrate-ui checkout; the pytest step under `coverage run`; new steps `coverage report`, `coverage xml`, `uvx diff-cover@12.0.0 ... --fail-under=90`.
- Added the coverage tooling line to `WORKING_AGREEMENT.md` "Dependency policy".
- Ran the card's commands, then the plant in `session_errors.py`, then reverted it (`git diff session_errors.py` is empty).

### signal_trace

None. Test-measurement configuration only.

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- coverage.py 7.14.1 configuration reference, https://coverage.readthedocs.io/en/7.14.1/config.html: "`[run] branch` (boolean, default False) Whether to measure branch coverage in addition to statement coverage"; "`[report] fail_under` (float) A target coverage percentage. If the total coverage measurement is under this value, then exit with a status code of 2. If you specify a non-integral value, you must also set `[report] precision` properly"; `[xml] output` default `coverage.xml`; `[run] source_dirs` added in 7.8.
- coverage.py "Specifying source files", https://coverage.readthedocs.io/en/7.14.1/source.html: `source` is "a comma- or newline-separated list of directories or importable names"; it "enables coverage.py to report on un-executed files"; "Only importable files (ones at the root of the tree, or in directories with a `__init__.py` file) will be considered"; "Patterns that start with a wildcard character are used as-is, other patterns are interpreted relative to the current directory". Consequence: `source` is written from `../substrate`, the directory the job runs in, and `omit` leads with `*/`. `scripts/` has no `__init__.py`, so it is listed as its own source directory.
- diff-cover 12.0.0 README (PyPI, https://pypi.org/project/diff-cover/12.0.0/) and CHANGELOG (https://github.com/Bachmann1234/diff_cover/blob/main/CHANGELOG): "By default, `diff-cover` compares the current branch to `origin/main`"; `--compare-branch=`; `--fail-under` ("return a non zero status code if the report quality/coverage percentage is below a certain threshold"); `--ignore-staged` / `--ignore-unstaged`: "(by default include them)", `--include-untracked`: "(by default ignore them)"; branch compares use `origin/main...HEAD` ("changes on the current branch since it diverged"); troubleshooting: `fatal: ambiguous argument 'origin/main...HEAD'` is fixed by fetching the main branch. 12.0.0 (released 2026-12-03) fixes changed-line numbers when uncommitted work sits above earlier changes (its changelog); the plant depends on that, so the pin is 12.0.0, not 11.0.5. It is one day old; the pin makes that visible.
- actions/checkout README (https://github.com/actions/checkout/blob/main/README.md): "Only a single commit is fetched by default ... Set `fetch-depth: 0` to fetch all history for all branches and tags."
- Changed-lines figure, 90%: Google Testing Blog, "Code Coverage Best Practices" (Carlos Arguelles, Marko Ivanković, Adam Bender; 2020), https://testing.googleblog.com/2020/08/code-coverage-best-practices.html: "While project wide goals above 90% are most likely not worth it, per-commit coverage goals of 99% are reasonable, and 90% is a good lower threshold." The post also gives project-wide levels "60% as acceptable, 75% as commendable and 90% as exemplary", and says teams should choose their own value. The 90% is the post's lower threshold for per-commit coverage, applied here as the diff-cover `--fail-under`.

### Measurement (log `02`, `03`; XML header)

Total 74.415% (`coverage report --precision=3`), 5021 statements, 1218 missed, 1522 branches, 200 partial. Line rate 3803/5021 = 75.74%; branch rate 1066/1522 = 70.04% (`coverage.xml` header). `fail_under = 74`; the margin is 0.415 points. Measured: `server.py`, `demo_topologies.py`, `gen_demo_records.py`, `session_errors.py`, `signals_gen.py`, `substrate_boundary.py`, and `scripts/*.py` (7 files). Omitted: the kernel (outside both source directories), `tests/`, `_deprecated/`, `node_modules/`. Five least-covered files:

| File | Stmts | Branches | Cover |
| --- | --- | --- | --- |
| `scripts/check_complexity.py` | 82 | 32 | 0% |
| `scripts/add_spdx_headers.py` | 74 | 36 | 0% |
| `scripts/make_icon.py` | 35 | 6 | 0% |
| `server.py` | 3630 | 1282 | 73% |
| `gen_demo_records.py` | 92 | 26 | 81% |

### What did not hold as the card wrote it

- `coverage report` and `coverage xml` take `--rcfile=../substrate-ui/.coveragerc` as well. The card lists only `coverage run` with it; without it the other two start in the kernel checkout, find the kernel's own configuration, and apply neither `fail_under` nor the source list. The CI steps carry the flag on all three.
- diff-cover returns 1 on today's branch (log `04`). It names `scripts/check_complexity.py (0.0%)`, 82 of 82 changed lines missing (32, 34-39, 41-44, ...). Cause: sprint 609's script is run by the pre-commit hook and no pytest test imports it, so coverage shows it at 0%. The branch changes two Python files against `origin/main` (`git diff --name-only origin/main...HEAD`): `scripts/check_complexity.py` (new) and `scripts/gen_kinds.py` (one line, covered, so it does not appear in the output). The CI step as written will fail on this branch until a test covers `check_complexity.py`; no test was added here (outside the card's files). A card for that test, or a decision to exclude the file, is open.
- diff-cover finds `scripts/` files although the XML records them as `check_complexity.py` with `<source>.../scripts</source>` as a second source entry: it matched `scripts/check_complexity.py` correctly (log `04`), so the two-source layout works.
- How diff-cover finds the repository: it runs in `substrate-ui` (the git working tree, where `git diff origin/main...HEAD` is valid) and is given `../substrate/coverage.xml`; it joins each `<source>` entry (absolute paths of the two source directories) with the class filename to match the repo-relative path from the diff. Running it from `../substrate` would diff the kernel repository instead.
- `.coverage` and `coverage.xml` appear only in the `../substrate` worktree (untracked there); substrate-ui's `.gitignore` is untouched and its `git status` shows neither.
- Full-suite time under coverage: 194.7 s (log `01`; the run without coverage was not timed here).

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `.coveragerc` exists; contains `fail_under` (1) and `branch = True` (1). [pass]
- `process/signal_reports/sprint-617-report.md` exists, with total line and branch coverage, the five least-covered files, `fail_under` and the diff-cover figure with its source. [pass]
- `ci.yml` pins diff-cover: line 83, `uvx diff-cover@12.0.0 ...`. [pass]
- `WORKING_AGREEMENT.md` "Dependency policy" line added. [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `01` | `uv run coverage run --rcfile=../substrate-ui/.coveragerc --branch -m pytest ../substrate-ui/tests -q` | exit 0; `445 passed, 5 skipped in 194.68s` [pass] |
| `02` | `uv run coverage report --rcfile=../substrate-ui/.coveragerc` | exit 0; TOTAL 74% [pass] |
| `03` | `uv run coverage xml --rcfile=../substrate-ui/.coveragerc` | exit 0 [pass] |
| `04` | `uvx diff-cover@12.0.0 ../substrate/coverage.xml --compare-branch=origin/main --fail-under=90` | exit 1; names `scripts/check_complexity.py`, as above [card's own fallback: "report the lines it names and why"] |
| `05`-`07` | plant: five-line untested `_plant_untested_617` appended to `session_errors.py`; coverage run (445 passed, 5 skipped, exit 0), xml (exit 0), diff-cover | diff-cover exit 1: `session_errors.py (16.7%): Missing lines 62-66` [pass] |
| `08` | same XML, `--exclude scripts/check_complexity.py` | exit 1: `session_errors.py (16.7%): Missing lines 62-66`; `Total: 6 lines, Missing: 5 lines` (the plant alone fails the gate) [pass] |
| `09` | YAML parse of `ci.yml` | exit 0; jobs `server-tests`, `web`, `secrets` [pass] |
| `10` | `coverage report --fail-under=75` (floor refusal) | exit 2; `Coverage failure: total of 74 is less than fail-under=75` [pass] |

Plant refusal line (log `07`): `session_errors.py (16.7%): Missing lines 62-66`, then `Failure. Coverage is below 90%.` Plant reverted: `git diff session_errors.py` is empty.

**overall:** partial. Everything holds except the diff-cover step returning 0 on today's branch (`scripts/check_complexity.py` untested).

### blackboard_append

Not written (the card forbids editing BLACKBOARD). Proposed for the Supervisor:

```
- **2026-12-03 agent-resolved** — diff-cover version and changed-lines figure for the coverage gate. Decision: diff-cover 12.0.0 through uvx; --fail-under=90. Grounds: project — plan D1; SDD — n/a; practice — diff-cover 12.0.0 changelog (uncommitted-line numbering fix the plant needs); Google Testing Blog 2020, "per-commit coverage goals of 99% are reasonable, and 90% is a good lower threshold". Revisit if: the hosted run shows a different total than 74.4% (the floor has 0.4 points of margin) or 12.0.0 regresses.
- **2026-12-03 open question** — scripts/check_complexity.py has no pytest test; diff-cover fails on this branch for it (82 of 82 lines). Add a test, or exclude the file, before the push.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the signal trace is empty by contract.

**Observations:**

- Vocabulary gap / missing pair: none (no signals).
- Payload anomaly: none.
- Timing: the coverage run costs 194.7 s on this machine; the job's previous pytest step was the same suite without the tracer.
- Other: the gate's first run fails by construction on the untested script; the plant proves the gate refuses on `session_errors.py` independently (log `08`).

**Dispositions:** the `check_complexity.py` failure is `blocked-on-user` in the sense of the card's own wording only if the Supervisor wants an exclusion; as a test gap it is recorded above.

### status_and_blockers

`status: complete-partial; deferred: diff-cover returns 1 on today's branch for scripts/check_complexity.py (no test imports it); re-visit: before the push, by a test card or an explicit exclusion.`

### artifact_payloads

Files changed: `.coveragerc` (new), `.github/workflows/ci.yml` (`server-tests` job: checkout `fetch-depth: 0`; steps `substrate-ui tests (under coverage, branch)`, `Coverage floor (coverage report)`, `Coverage XML`, `Coverage of changed lines (diff-cover)`), `WORKING_AGREEMENT.md` (one line under "Dependency policy"), `process/signal_reports/sprint-617-report.md` (this file). The contents are on disk at those paths.
