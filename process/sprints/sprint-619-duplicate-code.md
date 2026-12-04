# Sprint 619 — duplicate-code detection with jscpd

```yaml
---
id: 619
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D3)
---
```

## scope

Add jscpd, which finds copied blocks of code across languages, as a pinned dev dependency, configure it in `.jscpd.json` over `web/`, `electron/`, `harness/` (not `harness/fixtures/`), the top-level Python modules and `scripts/`, and run it as a CI step in the `web` job with a threshold equal to today's duplicated-lines percentage. One tool reads both TypeScript and Python here (the kernel, which has no Node, uses pylint). jscpd finds textual copies, not repeated concepts (the plan's source document). Verifiable property: the CI command exits 0 on the tree; a planted copy of an existing function pushes the percentage over the threshold and fails; the report records the smallest planted copy, in lines, that fails, so the gate's resolution is known.

**Verify first:** jscpd's npm page and README for its current 4.x release (npmjs.com/package/jscpd): the config file, `threshold`, `minLines` / `minTokens`, `format`, `ignore` / `pattern`, `reporters` and the exit behaviour when the threshold is exceeded. Cite the URLs and the wording.

## prerequisites

- 604 (closed): the `web` job runs the list and has Node and `npm ci`.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `.github/workflows/ci.yml` — the `web` job.
- `package.json`, `WORKING_AGREEMENT.md` "Dependency policy".
- `.gitignore` — jscpd writes a report directory; it must be ignored or written outside the tree.

## signal contract

### Emits

None.

### Consumes

- The source trees named above.

### Invariants

- No source file changes (the plant is reverted).
- jscpd is pinned exactly in `package.json` and recorded in "Dependency policy".

## artifact contract

### Files created

- `.jscpd.json`.
- `process/signal_reports/sprint-619-report.md` — today's duplicated-lines percentage, by format, the threshold, the five largest clones (files and line ranges), and the plant resolution.

### Files modified

- `package.json`, `package-lock.json` (jscpd; a `dup` script if useful), `.github/workflows/ci.yml` (one step), `WORKING_AGREEMENT.md` ("Dependency policy" line), `.gitignore` if the report directory needs it.

### Content assertions

- `.jscpd.json` sets `threshold` to today's figure and ignores `harness/fixtures/**`, `node_modules/**`, `web/dist/**`, `dist-main/**`, `_deprecated/**`.

### Command exit codes

Logs to `runs/packaged/sprint-619-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- The command the CI step runs returns 0.
- Plant: copy one existing function of about 40 lines from a file under `web/app/` into a new file `web/app/zz_plant_dup.ts`; the command returns non-zero. Repeat with smaller copies until it no longer fails; record the smallest failing size. Remove the plant file.
- YAML parse of `ci.yml` returns 0; `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The tree at `HEAD`; the plant file, created and removed within the card.

### Expected log substrings

- jscpd's percentage summary; the threshold failure line for the plant.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

CI fails when copied code raises the duplicated-lines percentage above today's level, and the report states how large a copy that takes.

## notes

- Do not commit or push. No plant file may remain.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the job, the dependency policy and `.gitignore`.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one config file and one CI step (plus the dependency record); one concept.
