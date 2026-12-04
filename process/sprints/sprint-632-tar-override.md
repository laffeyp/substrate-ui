# Sprint 632 — tar 8 under electron-builder, by `overrides`

```yaml
---
id: 632
status: closed-partial
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D7: the high advisories on tar)
---
```

## scope

tar 7.5.24 still carries 19 high advisories, fixed only in tar 8 (symlink-containment escapes, PAX header injection, memory exhaustion; `process/signal_reports/sprint-627-report.md`). Its two parents, `app-builder-lib` (electron-builder, `^7.5.7`) and `node-gyp` (under `@electron/rebuild`, `^7.5.4`), admit no tar 8 in any release (sprint 629). npm's `overrides` field is the documented way to replace a transitive version. Add `"overrides": { "tar": "<a fixed 8.x>" }` and accept it only if everything that uses tar still works: electron-builder packaging the app (it unpacks and packs archives with tar) and the packaged app's smoke test. If tar 8 breaks either (for example an API or module-format change its parents rely on), remove the override, report the failure and its cause, and close partial with the advisories standing. Verifiable property: with the override, `npm ls tar` shows only 8.x; `npm run pack:dev` exits 0; the packaged smoke test passes; `npm audit` no longer lists tar.

**Verify first:** npm's documentation for `overrides` (docs.npmjs.com/cli/configuring-npm/package-json#overrides); tar's changelog and README for 8.0.0 (github.com/isaacs/node-tar): what changed from 7 (exports, ESM or CommonJS, removed options) and whether `app-builder-lib`'s and `node-gyp`'s calls into tar (read them in `node_modules/app-builder-lib/` and `node_modules/node-gyp/lib/`) use anything that changed. Cite the URLs and the call sites.

## prerequisites

- 629 (closed-partial), 631 (closed or closed-partial).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/signal_reports/sprint-629-report.md` — the parents and ranges.
- `package.json`, `package-lock.json`.
- `RUNBOOK-2026-11-12-project-r10.md` — chapter 5 steps 8–10.
- `WORKING_AGREEMENT.md` — "Dependency policy" (record the override and its reason).

## signal contract

### Emits

None change; tar runs at packaging time only.

### Consumes

- `package-lock.json`; electron-builder's packaging.

### Invariants

- No source file changes.
- The override names `tar` only.

## artifact contract

### Files created

- `process/signal_reports/sprint-632-report.md` — tar's call sites in the two parents and whether 8.x changes them; the packaging and smoke results.

### Files modified

- `package.json` (`overrides`), `package-lock.json`, `WORKING_AGREEMENT.md`.

### Content assertions

- `npm ls tar` lists no 7.x.

### Command exit codes

Logs to `runs/packaged/sprint-632-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- `npm install` (to apply the override) and then `npm ci`: exit 0.
- `npm run pack:runtime`, `npm run pack:dev`: exit 0; the `.app` and `.dmg` written.
- `SMOKE_UNSIGNED=1 SMOKE_DRIVER=deterministic SMOKE_APP=$PWD/dist-electron/mac-arm64/Substrate.app npx tsx harness/shakeout/packaged_app_smoke.ts`: exit 0.
- `npm run test:unit`: exit 0.
- `npm audit --audit-level=high`: exit 0 if vite (631) and tar are both fixed; record the result.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- The lockfile at `HEAD`.

### Expected log substrings

- electron-builder's lines for the `.app` and `.dmg`; the smoke test's pass line.

### Expected runtime signals

- None change.

### Expected screenshot / visual state

- None.

## done criteria

electron-builder packages the app with tar 8, the packaged app passes its smoke test, and tar's advisories no longer apply; or the override is withdrawn with the reason.

## notes

- Do not commit or push. Do not install the bundle into `/Applications`. Never `pkill`.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers 629's findings, the lockfile and the packaging chapter.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable.
- [x] Observation contract present: packaging and the packaged smoke test.
- [x] Sprint sweet spot: two files; one concept.
