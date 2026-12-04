# Sprint 616 — `electron/build_commits.ts` fixed and `strict` on for `electron/`

```yaml
---
id: 616
status: closed
phase: analysis-tooling wave C
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card C4, file 4 of 4 and the setting)
---
```

## scope

Fix the 3 TS7006 errors in `electron/build_commits.ts` with type annotations only, then set `"strict": true` in `electron/tsconfig.json`, so `npm run build` (which runs `tsc -p electron`) and every later build compile Electron's main process with strict checks. After 614 and 615 this is the last file; `invariants.ts` and `signals.gen.ts` already report none. Verifiable property: `npx tsc -p electron` returns 0 with `strict` on; the emitted JavaScript for every file in `electron/` is byte-identical to what `HEAD` emits; a planted untyped parameter in `electron/menu.ts` is refused by `tsc -p electron`.

**Verify first:** typescriptlang.org/tsconfig for `strict` (the flags it turns on in the TypeScript version `package-lock.json` pins) and whether turning on `strict` can change emitted JavaScript (for example `alwaysStrict`, which adds `"use strict"`). If `alwaysStrict` changes the emitted files, record exactly which lines, and say whether the CommonJS output already carried `"use strict"`. Cite the URLs.

## prerequisites

- 614 and 615 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `electron/build_commits.ts`, `electron/tsconfig.json` — read in full.
- `tsconfig.json` (root) — for comparison; it sets `strict: true`.
- `process/signal_reports/sprint-614-report.md`, `sprint-615-report.md`.

## signal contract

### Emits

None change.

### Consumes

- The two files.

### Invariants

- Emitted JavaScript unchanged for every file in `electron/`, except for any change `strict`'s own flags make by design (reported line by line, with the documentation that says so).
- No `any`.

## artifact contract

### Files created

- `process/signal_reports/sprint-616-report.md`.

### Files modified

- `electron/build_commits.ts` (annotations), `electron/tsconfig.json` (`"strict": true`).

### Content assertions

- `electron/tsconfig.json` contains `"strict": true`.

### Command exit codes

Logs to `runs/packaged/sprint-616-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- Before the edits: `npx tsc -p electron --outDir <log dir>/emit-before`; after: `--outDir <log dir>/emit-after`; `diff -r` returns 0, or its differences are only those the Verify-first step documented.
- `npx tsc -p electron --noEmit` returns 0 with `strict` on.
- `rm -rf dist-main && npx tsc -p electron` returns 0 (the build's own command).
- Plant: add `export function zzPlant(x) { return x; }` to `electron/menu.ts`; `npx tsc -p electron --noEmit` returns non-zero with TS7006 at that line. Revert.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The two files at `HEAD`.

### Expected log substrings

- Plant: `TS7006`.
- `diff -r`: empty, or only the documented `strict` effects.

### Expected runtime signals

- None change.

### Expected screenshot / visual state

- None. If `diff -r` shows any change, the builder runs `npx tsx harness/shakeout/main_signals.ts` and `npx tsx harness/shakeout/menu_commands.ts` (each launches Electron from source with its own `SUBSTRATE_HOME`) and records their exit codes.

## done criteria

`electron/` compiles with `strict`; the compiled program is unchanged; an untyped parameter is refused by the build.

## notes

- Do not commit or push. Do not touch `server.py`.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers both files and the prior reports.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable.
- [x] Observation contract present, with gates named for the case where the emit changes.
- [x] Sprint sweet spot: two files; one concept.
