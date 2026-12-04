# Sprint 617 — Python branch coverage with a floor, and coverage of changed lines

```yaml
---
id: 617
status: closed-partial
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D1)
---
```

## scope

Measure how much of substrate-ui's Python the pytest suite runs, by line and by branch, and gate it two ways in CI's `server-tests` job. First, a floor on the whole: `coverage report` fails when total coverage drops below today's measured figure, rounded down (`fail_under`). Second, a gate on each change: `diff-cover` reads the coverage XML with the git diff against `origin/main` and fails when the share of changed Python lines the tests ran falls below a figure the card takes from a published source. Coverage says what ran, not what was checked (the plan's source document); mutation testing (card D8b) covers that gap later. The `coverage` package is in the kernel's `dev` extras at 7.14.1 (sprint 600). Verifiable property: the `server-tests` job's steps run locally and exit 0; a planted untested function on a branch fails diff-cover.

**Verify first:** coverage.py's documentation for 7.14 (coverage.readthedocs.io): `coverage run --branch`, `--rcfile`, `[run] source` and `omit`, `[report] fail_under` and `precision`, `coverage xml`; diff-cover's PyPI page and README for its current release: `--compare-branch`, `--fail-under`, and what it needs from git history; actions/checkout's README for `fetch-depth`. For the changed-lines figure, cite a published source with its number (for example Google's "Code Coverage Best Practices" on the Google Testing Blog, 2020, or Ivanković et al., "Code coverage at Google", ESEC/FSE 2019); quote the sentence the number comes from. Cite every URL.

## prerequisites

- 600 (closed): `server-tests` installs the kernel with `dev`, so `coverage` is present.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Scope, Wave D.
- `.github/workflows/ci.yml` — the `server-tests` job.
- `tests/conftest.py` — how the suite sets up (fresh `SUBSTRATE_HOME`, demo records).
- `package.json` — `test:py`.
- `WORKING_AGREEMENT.md` — "Dependency policy" (diff-cover runs through `uvx` at a pinned version, like pre-commit; record it).

## signal contract

### Emits

None. Test-measurement configuration only.

### Consumes

- The pytest suite and the substrate-ui Python modules.

### Invariants

- The suite's own results are unchanged: the coverage run reports the same `passed` and `skipped` counts as `npm run test:py` (445 passed, 5 skipped on 2026-12-03).
- `[run] source` measures substrate-ui's own Python (the top-level modules and `scripts/`), not the kernel and not the tests themselves; say exactly what is measured and what is omitted.

## artifact contract

### Files created

- `.coveragerc` — `[run] branch = True`, `source`, `omit`; `[report] fail_under` = today's total, rounded down to a whole percent.
- `process/signal_reports/sprint-617-report.md` — total line and branch coverage today, the five least-covered modules, the `fail_under` figure and the diff-cover figure with its source.

### Files modified

- `.github/workflows/ci.yml` — in `server-tests`: the substrate-ui checkout fetches enough history for diff-cover; the pytest step runs under `coverage run --rcfile=../substrate-ui/.coveragerc --branch -m pytest ../substrate-ui/tests -q`; then `coverage report`, `coverage xml`, and `uvx diff-cover@<version> coverage.xml --compare-branch=origin/main --fail-under=<figure>`. Keep `working-directory` as the job has it, and say in the report how diff-cover finds the git repository (the XML is written from the kernel directory; the diff is in `substrate-ui/`).
- `WORKING_AGREEMENT.md` — "Dependency policy": diff-cover, pinned, run through `uvx`.

### Content assertions

- `.coveragerc` contains `fail_under` and `branch = True`.
- `ci.yml` pins diff-cover's version.

### Command exit codes

Run locally the same commands the CI steps run, from the same directories (`../substrate` for coverage, as the job does). Logs to `runs/packaged/sprint-617-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- The coverage run returns 0 and its pytest summary reads 445 passed, 5 skipped.
- `coverage report` returns 0.
- `coverage xml` returns 0.
- `uvx diff-cover@<version> coverage.xml --compare-branch=origin/main --fail-under=<figure>` returns 0 against today's branch (its changed Python lines are the scripts and hooks of sprints 603–616; if it fails, report the lines it names and why).
- Plant: add an untested function of five or more lines to `session_errors.py` without committing it; rerun coverage and diff-cover. diff-cover reads staged and unstaged changes as well as commits by default (confirm in its README: the `--ignore-staged` / `--ignore-unstaged` flags), and returns non-zero naming `session_errors.py`. Revert the file (`git diff session_errors.py` empty).
- YAML parse of `ci.yml` returns 0.

## observation contract

### Input fixtures

- The suite at `HEAD`; the uncommitted plant.

### Expected log substrings

- Coverage run: `445 passed, 5 skipped`.
- Plant: diff-cover's failure line naming `session_errors.py`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None. The hosted run is observed by the Supervisor after the push.

## done criteria

CI measures Python line and branch coverage, fails below today's total, and fails a change whose new Python lines are under-tested by the cited figure.

## notes

- Do not commit or push.
- Coverage data files (`.coverage`, `coverage.xml`) are output; confirm `.gitignore` covers them or say they appear only in the kernel directory, which is a separate worktree.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the job, the suite setup and the dependency policy.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: the CI commands run locally, a plant.
- [x] Observation contract present.
- [x] Sprint sweet spot: two config files and one policy line; one concept.
