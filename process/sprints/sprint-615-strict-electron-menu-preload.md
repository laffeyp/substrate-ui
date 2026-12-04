# Sprint 615 — `electron/menu.ts` and `electron/preload.ts` pass tsc's `strict` checks

```yaml
---
id: 615
status: closed
phase: analysis-tooling wave C
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card C4, files 2 and 3 of 4)
---
```

## scope

Under `npx tsc -p electron --strict --noEmit`, `electron/menu.ts` reports 8 errors and `electron/preload.ts` 7, all TS7006 (a parameter implicitly `any`). Fix each with a type annotation only, so the JavaScript tsc emits for both files is byte-identical before and after. `preload.ts` runs in each window's preload context and exposes the IPC bridge, so the emitted-JavaScript diff-to-zero is the observation contract. Verifiable property: the strict run reports no error in either file, and `dist-main/menu.js` and `dist-main/preload.js` are unchanged.

**Verify first:** typescriptlang.org/tsconfig for `noImplicitAny`; Electron's types in `node_modules/electron/electron.d.ts` for every Electron parameter type you write (`MenuItemConstructorOptions`, `IpcRendererEvent` and the like). Cite the `.d.ts` lines.

## prerequisites

- 614 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `electron/menu.ts`, `electron/preload.ts` — read each in full.
- `electron/main.ts` — the parts that call into `menu.ts` and that handle the IPC channels `preload.ts` names (search for the channel strings).
- `process/signal_reports/sprint-614-report.md` — the method 614 used.

## signal contract

### Emits

None change; emitted JavaScript unchanged.

### Consumes

- The two files.

### Invariants

- Emitted JavaScript unchanged for every file in `electron/`.
- No `any`; each `as` reported with its reason.
- `electron/tsconfig.json` unchanged.

## artifact contract

### Files created

- `process/signal_reports/sprint-615-report.md`.

### Files modified

- `electron/menu.ts`, `electron/preload.ts` — annotations only.

### Content assertions

- No new `any` in either file.

### Command exit codes

Logs to `runs/packaged/sprint-615-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- `npx tsc -p electron --outDir <log dir>/emit-before` before the edits, `--outDir <log dir>/emit-after` after; `diff -r` of the two returns 0.
- `npx tsc -p electron --strict --noEmit 2>&1 | grep -E '^electron/(menu|preload).ts'` prints nothing.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The two files at `HEAD`.

### Expected log substrings

- `diff -r` empty.

### Expected runtime signals

- None change.

### Expected screenshot / visual state

- None.

## done criteria

`menu.ts` and `preload.ts` have no `strict` error, and their compiled JavaScript is unchanged.

## notes

- Do not commit or push. A fix that would change emitted JavaScript is left and recorded; the card then closes partial.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the files and their callers.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: two files; one concept.
