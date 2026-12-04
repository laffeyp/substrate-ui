# Sprint 625 — import-graph rules for TypeScript: no new cycles

```yaml
---
id: 625
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D6)
---
```

## scope

Add dependency-cruiser, which checks a JavaScript/TypeScript import graph against rules, as an exact-pinned dev dependency with `.dependency-cruiser.cjs`, and one rule, `no-circular`, over `web/`, `electron/` and `harness/` (not `harness/fixtures/`). Today's cycles are recorded in dependency-cruiser's known-violations file, which is its own baseline: with `--ignore-known`, only a cycle not in that file fails. Run it in the hook list (it is fast) and so in CI. Forbidden-edge rules ("`web/app/derive` imports nothing from `web/app/editor`") are not written here; the refactor card that fixes each boundary adds its rule. Verifiable property: the check exits 0 on the tree; a planted two-module cycle is refused at commit.

**Verify first:** dependency-cruiser's documentation (github.com/sverweij/dependency-cruiser, its `doc/` folder) for its current release: `depcruise --init` and the config it writes, the `no-circular` rule (`to: { circular: true }`), `depcruise-baseline` (or the current name of the command that writes known violations), `--ignore-known`, `tsConfig` options for TypeScript resolution, and the open issue on type-only imports and `no-circular` that the plan's source document names (find it on the tracker; say whether this repository is affected and how `tsPreCompilationDeps` or `dependencyTypesNot` treat type-only imports). Cite every URL.

## prerequisites

- 603 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `.pre-commit-config.yaml`, `tsconfig.json`, `harness/tsconfig.json`, `electron/tsconfig.json`, `package.json`.
- `WORKING_AGREEMENT.md` — "Dependency policy", the "Commit hook" line (hook count), and `.githooks/pre-commit`'s comment (hook count).

## signal contract

### Emits

None.

### Consumes

- The import graph.

### Invariants

- No source file changes (the plant is reverted).
- dependency-cruiser exact-pinned and recorded.

## artifact contract

### Files created

- `.dependency-cruiser.cjs`, the known-violations file (`.dependency-cruiser-known-violations.json` or the documented default).
- `process/signal_reports/sprint-625-report.md` — the count of cycles today, the five shortest, and how type-only imports are treated.

### Files modified

- `package.json`, `package-lock.json`, `.pre-commit-config.yaml` (hook `import-cycles`), `WORKING_AGREEMENT.md`, `.githooks/pre-commit` (hook count to thirteen and the list).

### Content assertions

- The config has one rule named `no-circular` at severity `error`.

### Command exit codes

Logs to `runs/packaged/sprint-625-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- First run without known violations: record the cycle count.
- The hook's command with `--ignore-known`: exit 0.
- Plant: two new files `web/app/zz_plant_a.ts` and `web/app/zz_plant_b.ts` that import each other, staged with the card's files; `git commit -m plant` exits non-zero with `import-cycles` naming both; `git reset -q HEAD`; remove the two plant files.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- The graph at `HEAD`; the two plant files.

### Expected log substrings

- Plant: `no-circular` and both plant paths.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

A new import cycle is refused at commit; today's cycles are recorded as known violations.

## notes

- Do not commit (except the planted commit) or push. No plant file may remain.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the tsconfigs, the list and the records.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one config and its baseline, one hook (plus records); one concept.
