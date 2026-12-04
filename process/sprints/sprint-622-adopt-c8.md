# Sprint 622 — client-spec coverage through c8

```yaml
---
id: 622
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (follow-up to D2; BLACKBOARD 2026-12-03 agent-resolved on the acceptance test)
---
```

## scope

Adopt c8 12.0.0 for the client specs' coverage, replacing Node's own coverage in `test:unit:coverage`. Sprint 621 measured c8 over 40 runs of the unchanged tree: identical totals (with `--all`: lines 42.29%, branches 80.58%, functions 78.19%, 129 files) and identical sets of covered lines, branches and functions; only hit counts varied. The gates read only percentages and covered-or-not, so their verdicts are stable (the BLACKBOARD's 2026-12-03 `agent-resolved` entry on the acceptance test). Apply sprint 621's saved variant (`runs/packaged/sprint-621-20261204T0000/c8-variant.patch`), set c8's `--check-coverage` thresholds at the measured levels rounded down (lines 42, branches 80, functions 78), point the LCOV diff-cover step in `ci.yml` at c8's LCOV file, and record c8 in `WORKING_AGREEMENT.md`'s "Dependency policy". Verifiable property: five runs give identical totals and an identical covered-set hash (each LCOV with every `DA:` count reduced to 0 or 1 and every `BRDA:` count reduced the same way, then hashed); a run with a threshold one point above the measured level fails; a planted untested function fails diff-cover.

**Verify first:** c8's README at 12.0.0 for `--check-coverage`, `--lines`, `--branches`, `--functions`, `--all`, `--reporter`, `--report-dir`, and its exit code when a threshold is missed. Cite the URLs.

## prerequisites

- 621 (closed-partial): the variant patch and the measurements.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/signal_reports/sprint-621-report.md` — read in full.
- `runs/packaged/sprint-621-20261204T0000/c8-variant.patch`.
- `package.json`, `.github/workflows/ci.yml` (the `web` job's coverage and LCOV diff-cover steps), `WORKING_AGREEMENT.md` "Dependency policy".

## signal contract

### Emits

None. The specs' behaviour is unchanged.

### Consumes

- The specs and `web/`.

### Invariants

- 274 specs pass, 0 fail, under c8.
- `test:unit` (no coverage) unchanged.
- c8 is exact-pinned.

## artifact contract

### Files created

- `process/signal_reports/sprint-622-report.md` — the five runs' totals and covered-set hashes, the normalising command used, the thresholds.

### Files modified

- `package.json`, `package-lock.json`, `.github/workflows/ci.yml`, `WORKING_AGREEMENT.md`.

### Content assertions

- `package.json` has `"c8": "12.0.0"` and `test:unit:coverage` runs c8 with `--check-coverage --lines 42 --branches 80 --functions 78` (or the flag form c8's README gives).
- `ci.yml`'s LCOV diff-cover step names c8's LCOV path.

### Command exit codes

Logs to `runs/packaged/sprint-622-<stamp>/NN-<name>.log`, each ending `exit=<n>`. Use bash with `set -o pipefail` for every logged command.

- `npm ci` returns 0 (so `node_modules` matches the lockfile).
- Five runs of `npm run test:unit:coverage`, each exit 0 with 274 passed; five identical totals; five identical covered-set hashes.
- One run with `--lines 43` in place of 42: exit non-zero naming lines.
- diff-cover over c8's LCOV against `origin/main`: exit 0.
- Plant: an exported, untested five-line function added (uncommitted) to a file in `web/app/derive/`; diff-cover exit non-zero naming the file; revert.
- YAML parse of `ci.yml`; `uvx pre-commit@4.7.0 run --all-files` (report as not run if denied).

## observation contract

### Input fixtures

- The specs at `HEAD`; the uncommitted plant.

### Expected log substrings

- Five identical totals lines; five identical hashes; the threshold failure for `--lines 43`.

### Expected runtime signals

- None change.

### Expected screenshot / visual state

- None.

## done criteria

The client-spec coverage gate runs through c8, counts all of `web/`, holds at today's levels, and gives the same verdict every run.

## notes

- Do not commit or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the measurements, the patch and the files it touches.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable: hashed runs, a threshold probe, a plant.
- [x] Observation contract present.
- [x] Sprint sweet spot: one script and one CI step (plus the dependency record); one concept.
