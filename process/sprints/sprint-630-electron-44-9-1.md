# Sprint 630 — Electron 44.4.5 to 44.9.1

```yaml
---
id: 630
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D7: "a finding is fixed by a lock bump in its own card")
---
```

## scope

Electron 44.4.5 carries advisory GHSA-jr5w-w6x2-84p9 (high: mitigation for compromised eMudhra intermediate certificates), fixed in 44.9.1. Electron is a devDependency (`"electron": "^44.4.5"`), but electron-builder bundles that runtime into the shipped app, so this advisory reaches users. Raise the lockfile to 44.9.1, inside the declared range; set the declared minimum to `^44.9.1` so a fresh install cannot resolve below the fix. Electron runs the app, so the observation contract is the app running: the Electron gates against source and a packaged-app smoke test. Verifiable property: `npm ls electron` reads 44.9.1; the named gates pass; the packaged app launches and its smoke test passes.

**Verify first:** Electron's release notes for 44.5 through 44.9.1 (github.com/electron/electron/releases, or releases.electronjs.org) for any breaking change, deprecation or changed default that touches what `electron/main.ts` and `electron/preload.ts` use (window options, `webPreferences`, `protocol`, `session`, `dialog`, IPC); the advisory page for GHSA-jr5w-w6x2-84p9. Cite the URLs and list each note that touches the app, or say none does.

## prerequisites

- 629 (closed or closed-partial).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `package.json`, `package-lock.json` (search it for `node_modules/electron`).
- `electron/main.ts`, `electron/preload.ts` — what Electron APIs the app uses (search; do not change them).
- `RUNBOOK-2026-11-12-project-r10.md` — chapter 5 steps 9–14 (packaging and the gates against a bundle) and chapter 7 (`npm run electron`).
- `WORKING_AGREEMENT.md` — "Observation contract environment" and "Build and verification commands".

## signal contract

### Emits

The main process's tags (`electron/signals.gen.ts`) are unchanged; the gates below read them (`main_signals.ts` asserts them), and their passing shows Electron still emits what the vocabulary names.

### Consumes

- The Electron runtime.

### Invariants

- No source file changes.
- Only `electron`'s declared minimum and the lockfile change.

## artifact contract

### Files created

- `process/signal_reports/sprint-630-report.md` — the release notes read and what each means for the app; each gate's result.

### Files modified

- `package.json` (`"electron": "^44.9.1"`), `package-lock.json`.

### Content assertions

- `npm ls electron` prints `electron@44.9.1`.

### Command exit codes

Logs to `runs/packaged/sprint-630-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- `npm ci`: exit 0.
- `npx tsc -p electron`, `npx vite build`: exit 0.
- Against source: `SHAKEOUT_AXIS=C SHAKEOUT_RUNS=1 npx tsx harness/shakeout/run.ts`, `npx tsx harness/shakeout/lifecycle_gates.ts`, `npx tsx harness/shakeout/main_signals.ts`, `npx tsx harness/shakeout/csp_holds.ts`, `npx tsx harness/shakeout/menu_commands.ts`: each exit 0. Each gate launches Electron with its own `SUBSTRATE_HOME` and `--user-data-dir`; none touches the installed apps.
- Package and smoke: `npm run pack:runtime`, then electron-builder as `pack:dev` runs it (after `npx vite build` and `npx tsc -p electron`, since `npm run build` stops at mypy on `server.py`), then `SMOKE_UNSIGNED=1 SMOKE_DRIVER=deterministic SMOKE_APP=$PWD/dist-electron/mac-arm64/Substrate.app npx tsx harness/shakeout/packaged_app_smoke.ts`: exit 0.
- The packaged app's `Info.plist` or `Contents/Frameworks/Electron Framework.framework` version reads 44.9.1.
- `npm audit --json`: electron no longer listed.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### UI driving steps

- The gates above drive the app's windows themselves (Axis C flows, lifecycle F5–F8, the menu commands).

### Expected log substrings

- Each gate's own pass line; the smoke test's pass line.

### Expected runtime signals

- `main_signals.ts` passes: the main process's tags fire as the vocabulary names them.

### Expected screenshot / visual state

- None beyond what the gates assert.

## done criteria

The app builds, runs its Electron gates and its packaged smoke test on Electron 44.9.1, and the certificate advisory no longer applies.

## notes

- Do not commit or push. Do not install the bundle into `/Applications`; do not quit or open either installed app. Never `pkill`; stop only processes you started.
- If a gate fails, compare with the same gate on Electron 44.4.5 (restore the lockfile, `npm ci`, run it) before diagnosing; report both results.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the API surface used, the runbook chapters and the observation environment.
- [x] Signal contract names the gate that checks the main process's tags.
- [x] Artifact contract is gradable.
- [x] Observation contract present: gates and the packaged smoke test.
- [x] Sprint sweet spot: two files; one concept.
