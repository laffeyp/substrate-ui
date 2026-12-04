# Sprint 618 — coverage of the client specs

```yaml
---
id: 618
status: closed-partial
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D2)
---
```

## scope

Measure what the 274 client unit specs (`web/reveal/__tests__/*.spec.ts`, `web/app/__tests__/*.spec.ts`, run by `npx tsx --test`) execute of the TypeScript under `web/`, with Node's built-in test-runner coverage, and gate it: thresholds for lines, branches and functions at today's measured levels, and an LCOV report that diff-cover reads beside sprint 617's Python report, so changed TypeScript lines are gated too. Coverage of the Electron gates (Chromium coverage through Playwright) is a separate, larger job and is not in this card. Verifiable property: the specs run with coverage on and exit 0 at the thresholds; the LCOV report names `.ts` source files (not compiled output); a planted untested exported function on a branch fails diff-cover.

**Verify first:** Node's documentation (nodejs.org/api/test.html and nodejs.org/api/cli.html) for `--experimental-test-coverage`, `--test-coverage-lines`, `--test-coverage-branches`, `--test-coverage-functions`, `--test-coverage-include` / `--test-coverage-exclude`, `--test-reporter=lcov` with `--test-reporter-destination`, and the Node version each appeared in. CI runs Node 22 (`setup-node` `node-version: "22"`, which resolves to the latest 22.x); this machine runs v25.9.0; confirm each flag exists in the 22.x line CI resolves to. tsx's documentation (tsx.is) for how `tsx --test` passes Node flags and whether coverage maps back to `.ts` through source maps. diff-cover's README for LCOV input. Cite every URL.

## prerequisites

- 617 (closed): diff-cover is pinned and runs in CI.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `package.json` — `test:unit`.
- `.github/workflows/ci.yml` — the `web` job's "Client unit specs" step and the `server-tests` job's diff-cover step from 617.
- `process/signal_reports/sprint-617-report.md` — the diff-cover figure and its source.

## signal contract

### Emits

None. The specs' own emits are unchanged; `npm run signals` still runs first in `test:unit`.

### Consumes

- The specs and `web/`.

### Invariants

- The specs' results are unchanged: 274 pass, 0 fail.
- Coverage measures `web/` source, not the spec files themselves and not `node_modules/`.

## artifact contract

### Files created

- `process/signal_reports/sprint-618-report.md` — today's line, branch and function coverage, the thresholds set, the five least-covered files under `web/`.

### Files modified

- `package.json` — `test:unit` (or a new `test:unit:coverage` script that CI calls; say which and why), `.github/workflows/ci.yml` — the specs step with coverage, and a diff-cover step over the LCOV report with the same figure 617 cited.

### Content assertions

- The LCOV file's `SF:` lines name `.ts` or `.tsx` files under `web/`.

### Command exit codes

Logs to `runs/packaged/sprint-618-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- The specs with coverage on return 0; the summary reads 274 passed, 0 failed.
- `grep -c '^SF:.*\.tsx\?$' <lcov file>` is greater than 0.
- diff-cover over the LCOV against `origin/main` returns 0 on today's branch, or the report names the lines.
- Plant: add an exported, untested function of five or more lines to a file in `web/app/derive/` without committing it; rerun coverage and diff-cover (which reads uncommitted changes by default): non-zero, naming the file. Revert the file.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The specs at `HEAD`; the uncommitted plant.

### Expected log substrings

- `pass 274`, `fail 0`; the coverage summary table; diff-cover's failure naming the planted file.

### Expected runtime signals

- None change.

### Expected screenshot / visual state

- None.

## done criteria

The client specs run with coverage thresholds at today's levels, and changed TypeScript lines are gated by diff-cover like changed Python lines.

## notes

- Do not commit or push.
- If Node 22 lacks a flag the card needs, report which flag and which version adds it; do not change CI's Node version in this card.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the script, the job and 617's figure.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: two files; one concept.
