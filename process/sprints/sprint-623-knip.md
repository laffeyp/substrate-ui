# Sprint 623 — dead TypeScript: knip

```yaml
---
id: 623
status: closed-partial
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D4)
---
```

## scope

Add knip, which finds unused files, unused exports and unused or undeclared dependencies in a TypeScript project by walking from its entry files, as an exact-pinned dev dependency with a `knip.json`, and run it as a CI step in the `web` job before the build. Entry files: `web/reveal.ts`, `electron/main.ts`, `electron/preload.ts`, every `harness/` script that `package.json` runs (`npx tsx harness/...`), `web/vm/tools/check-vocabulary-parity.ts`, and the spec globs (`web/reveal/__tests__/*.spec.ts`, `web/app/__tests__/*.spec.ts`). What knip reports on the first run is the baseline: each finding is held in knip's ignore configuration with a reason (a `//` comment in a `knip.jsonc`, or knip's documented equivalent), grouped by kind. Verifiable property: the CI command exits 0 on the tree; a planted exported function that nothing imports is reported and fails the step.

**Verify first:** knip's documentation (knip.dev) for its current release: `entry` and `project` globs, how it reads `package.json` scripts (including `npx tsx <file>`), the `ignore`, `ignoreDependencies` and `ignoreExportsUsedInFile` options, `.jsonc` support for comments, its exit code with findings, and the `--include` flag. Cite the URLs.

## prerequisites

- 621 (closed-partial): measuring steps run before the build in `ci.yml`.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `package.json` — every `scripts` entry (to list the harness entry files).
- `tsconfig.json`, `harness/tsconfig.json`, `electron/tsconfig.json`.
- `.github/workflows/ci.yml` — the `web` job.
- `WORKING_AGREEMENT.md` — "Dependency policy".

## signal contract

### Emits

None.

### Consumes

- The TypeScript project.

### Invariants

- No source file changes (the plant is reverted); nothing knip reports is deleted or fixed in this card.
- knip exact-pinned and recorded in "Dependency policy".

## artifact contract

### Files created

- `knip.jsonc` (or `knip.json` if comments are not supported; then the reasons go in the report).
- `process/signal_reports/sprint-623-report.md` — counts by finding kind on the first run, the ten most notable findings, and the entry list.

### Files modified

- `package.json`, `package-lock.json`, `.github/workflows/ci.yml` (one step before the build), `WORKING_AGREEMENT.md`.

### Content assertions

- The config lists every entry file named in the scope.

### Command exit codes

Logs to `runs/packaged/sprint-623-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- First run with no ignores: record the counts (non-zero exit expected).
- The CI command with the baseline in place: exit 0.
- Plant: add `export function zzPlantUnused(): number { return 1; }` to `web/app/derive/anchor.ts` (uncommitted); the command exits non-zero naming `zzPlantUnused`; revert.
- YAML parse of `ci.yml`; `uvx pre-commit@4.7.0 run --all-files` (report as not run if denied).

## observation contract

### Input fixtures

- The tree at `HEAD`; the plant.

### Expected log substrings

- Plant: `zzPlantUnused`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

CI reports a new unused export, file or dependency in the TypeScript project; today's findings are baselined with reasons.

## notes

- Do not commit or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the scripts, the tsconfigs and the workflow.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one config file and one CI step (plus the dependency record); one concept.
