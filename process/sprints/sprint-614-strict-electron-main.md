# Sprint 614 — `electron/main.ts` passes tsc's `strict` checks

```yaml
---
id: 614
status: closed
phase: analysis-tooling wave C
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card C4, file 1 of 4)
---
```

## scope

`electron/tsconfig.json` does not set `strict`, so `electron/` compiles with implicit `any` allowed. `npx tsc -p electron --strict --noEmit` reports 70 errors, 52 of them in `electron/main.ts`: 24 TS7006 (parameter implicitly `any`), 11 TS7005 and 5 TS7034 (variable implicitly `any`), 7 TS18046 (a `catch` value of type `unknown` used as if typed), 3 TS2345, 1 TS2322, 1 TS7019. Fix every one in `electron/main.ts` with type annotations only, so that the JavaScript tsc emits is byte-identical before and after. Electron's main process is the app's runtime, so this card's observation contract is that diff-to-zero: a fix whose emitted JavaScript differs is not allowed in this card. Verifiable property: `npx tsc -p electron --strict --noEmit` reports no error in `electron/main.ts`, and `dist-main/main.js` compiled from the fixed file equals the one compiled from `HEAD`, byte for byte.

**Verify first:** the TypeScript handbook's pages on `strict`, `noImplicitAny` and `useUnknownInCatchVariables` (typescriptlang.org/tsconfig), and that type annotations, `as` assertions and `satisfies` are erased from emitted JavaScript. Where a fix needs a type from Electron or Node, read the type in `node_modules/electron/electron.d.ts` or `node_modules/@types/node/`, not from memory. Cite the URLs and the `.d.ts` lines relied on.

## prerequisites

- 601 (closed): the build passes on the tree apart from the `server.py` mypy step.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `electron/main.ts` — read in full (about 1,000+ lines; read every line, in parts if needed).
- `electron/tsconfig.json`, `electron/invariants.ts`, `electron/signals.gen.ts` — what `main.ts` imports.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Wave C, card C4.

## signal contract

### Emits

None change. `main.ts` emits the main process's tags (`APP_BOOTED` and others in `electron/signals.gen.ts`); the emitted JavaScript is unchanged, so every emit site is unchanged. The report's `signal_trace` says so.

### Consumes

- `electron/main.ts` and its imports.

### Invariants

- Emitted JavaScript unchanged: `dist-main/main.js` identical before and after.
- No `any` is introduced, explicit or implicit. Prefer the real type (an Electron or Node type, a type already declared in `electron/`). Where the value is truly untyped (a parsed JSON body, a `catch` value), use `unknown` and narrow with a construct tsc erases, such as an `as` assertion. A runtime check (`instanceof`, a type-guard function) changes the emitted JavaScript and is not allowed here. Report each `as` with its reason.
- `electron/tsconfig.json` is not changed in this card (strict is set by sprint 616).
- No other file changes.

## artifact contract

### Files created

- `process/signal_reports/sprint-614-report.md` — each fix by line (the error code, the type added, its source).

### Files modified

- `electron/main.ts` — Edit tool; annotations only.

### Content assertions

- `grep -c ': any\b\|<any>\|as any' electron/main.ts` is not higher after than before.

### Command exit codes

Logs to `runs/packaged/sprint-614-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- Before: `npx tsc -p electron --outDir <log dir>/emit-before` returns 0 (compiles `HEAD`'s files to a scratch directory inside the log folder).
- After: `npx tsc -p electron --strict --noEmit 2>&1 | grep '^electron/main.ts'` prints nothing.
- After: `npx tsc -p electron --outDir <log dir>/emit-after` returns 0.
- `diff -r <log dir>/emit-before <log dir>/emit-after` returns 0 (no difference in any emitted file).
- `npx tsc -p electron --noEmit` (without `--strict`) returns 0.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- `electron/main.ts` at `HEAD`.

### Expected log substrings

- The `diff -r` log is empty apart from `exit=0`.

### Expected runtime signals

- None change (emitted JavaScript identical).

### Expected screenshot / visual state

- None. Because the compiled program is byte-identical, the Electron gates would run the same code; they are not run in this card.

## done criteria

`electron/main.ts` has no `strict` error, and the JavaScript it compiles to is unchanged.

## notes

- Do not commit or push. Do not touch `server.py`.
- If a fix cannot be made without changing emitted JavaScript, leave that error, record it in the report with the reason, and close the card as partial.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the file and what it imports.
- [x] Signal contract states nothing changes and why.
- [x] Artifact contract is gradable: per-file error count, emit diff-to-zero.
- [x] Observation contract present (diff-to-zero of the compiled program).
- [x] Sprint sweet spot: one file; one concept.
