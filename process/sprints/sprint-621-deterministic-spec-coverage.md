# Sprint 621 — deterministic coverage of the client specs; tooling steps before the build

```yaml
---
id: 621
status: closed-partial
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (follow-up to D2)
---
```

## scope

Two changes.

First, the client-spec coverage gate (sprint 618) gives different totals on identical runs: 45 runs of the unchanged tree gave lines 81.73–82.09%. Sprint 618's report traces the cause to Node's test runner, which merges each spec process's V8 coverage file in directory order, and its `mergeCoverageRanges` depends on that order (`lib/internal/test_runner/coverage.js`, Node 22.23.5, lines 323–343 and 640–690). The swing is 30 lines of `web/vm/session_controller.ts` and single declaration lines in six other files, so diff-cover's verdict on a change touching those lines can also flip. Node also reports only the 63 files some spec loads, of 129 under `web/`. Replace Node's coverage with c8 (github.com/bcoe/c8), which collects the same V8 coverage through `NODE_V8_COVERAGE` and converts and merges it with `v8-to-istanbul` and istanbul's coverage map; with `--all` it also counts files no spec loads. Accept c8 only if it is deterministic: 20 consecutive runs of the unchanged tree must give identical totals and an identical LCOV file. If c8 is not deterministic either, do not adopt it: report the mechanism and the measurements, and leave sprint 618's Node setup in place. Then set the thresholds at the measured levels (rounded down to whole percents) and point diff-cover at c8's LCOV.

Second, in the `web` job of `.github/workflows/ci.yml`, the steps added by sprints 618 and 619 (jscpd, the coverage run, the LCOV diff-cover step) sit after `npm run build`; a failed step stops the steps after it, so while the build fails (it does today, at mypy on `server.py`) none of them runs on GitHub. Move those three steps before the build step, so every measuring check runs whatever the build's result.

Verifiable property: 20 identical runs, identical totals and LCOV (shown by a hash of each run's LCOV file); thresholds at the measured level; in `ci.yml`, the jscpd, spec-coverage and LCOV diff-cover steps come before `npm run build`.

**Verify first:** c8's README for its current release (npmjs.com/package/c8, github.com/bcoe/c8): `--all`, `--include` / `--exclude`, `--src`, `--reporter=lcov` and `text-summary`, `--check-coverage` with `--lines` / `--branches` / `--functions`, how it handles source maps for code run through `tsx`, and how it runs a command whose child processes also write coverage (the spec runner forks one process per file). GitHub's workflow-syntax documentation on what happens to later steps when a step fails (`if:` and the default `success()`). Cite the URLs and wording.

## prerequisites

- 618 (closed-partial).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/signal_reports/sprint-618-report.md` — read in full: the measurements, the mechanism, the thresholds.
- `package.json` — `test:unit`, `test:unit:coverage`.
- `.github/workflows/ci.yml` — the `web` job.
- `.gitignore` — `coverage/`.
- `WORKING_AGREEMENT.md` — "Dependency policy" (c8 is a new dev dependency, exact-pinned, recorded there).

## signal contract

### Emits

None. The specs' own behaviour is unchanged.

### Consumes

- The specs and `web/`.

### Invariants

- The specs' results are unchanged: 274 pass, 0 fail, under c8 as under plain `npm run test:unit`.
- `test:unit` (no coverage) is unchanged.
- The steps moved in `ci.yml` keep their commands; only their order changes.

## artifact contract

### Files created

- `process/signal_reports/sprint-621-report.md` — c8's version; the 20 runs' totals and LCOV hashes; the thresholds; total line, branch and function coverage with `--all`, and the count of files measured.

### Files modified

- `package.json`, `package-lock.json` (c8; `test:unit:coverage` uses it), `.github/workflows/ci.yml` (the LCOV path if it changes; the three steps moved before the build), `WORKING_AGREEMENT.md` ("Dependency policy").

### Content assertions

- `package.json` pins c8 exactly.
- In `ci.yml`'s `web` job, the step running `npm run dup`, the step running `npm run test:unit:coverage` and the LCOV diff-cover step each come before the step running `npm run build`.

### Command exit codes

Logs to `runs/packaged/sprint-621-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- Twenty runs of `npm run test:unit:coverage` under c8, each exit 0 with 274 passed; record each run's three totals and `shasum -a 256` of its LCOV file. All twenty identical.
- diff-cover over the LCOV against `origin/main` returns 0.
- Plant: an exported, untested five-line function added (uncommitted) to a file in `web/app/derive/`; diff-cover returns non-zero naming the file; revert.
- YAML parse of `ci.yml` returns 0.
- `uvx pre-commit@4.7.0 run --all-files` returns 0, or is reported as not run if your session denies it.

## observation contract

### Input fixtures

- The specs at `HEAD`; the uncommitted plant.

### Expected log substrings

- Twenty identical totals; twenty identical LCOV hashes.

### Expected runtime signals

- None change.

### Expected screenshot / visual state

- None.

## done criteria

The client-spec coverage gate gives the same verdict on the same tree every run, counts every file under `web/`, and runs on GitHub even when the build fails.

## notes

- Do not commit or push.
- If c8 is not deterministic, stop after measuring; the card closes partial with the mechanism reported, and `ci.yml`'s step order is still fixed.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers 618's findings, the scripts and the workflow.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable: 20 hashed runs, thresholds, step order, a plant.
- [x] Observation contract present.
- [x] Sprint sweet spot: two files (plus the dependency record); two small concepts tied to one gate (its determinism and where it runs).
