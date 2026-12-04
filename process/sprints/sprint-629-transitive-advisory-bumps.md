# Sprint 629 — lock bumps for the four transitive packages at high or critical

```yaml
---
id: 629
status: closed-partial
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D7: "a finding is fixed by a lock bump in its own card")
---
```

## scope

`npm audit` (sprint 627) reports four transitive packages at high or critical, all in the build and test toolchain:
- `cross-spawn` 7.0.6, critical and high (fix 7.1.0), pulled in by eslint, electron-builder (`builder-util`, `@malept/cross-spawn-promise`), c8 (`foreground-child`), jscpd (`execa`);
- `source-map-js` 1.2.1, high (fix 1.2.2), through jsdom (`css-tree`) and vite;
- `tar` 7.5.22, high (most advisories fixed in 8.0.0, one in 7.5.24), through electron-builder (`app-builder-lib`, `node-gyp`);
- `undici` 7.29.1 and 6.29.0, high (fixes 7.30.1 and 6.29.1), through jsdom, `@electron/get` and `node-gyp`.

Raise each to a fixed version inside the ranges its parents declare, by updating the lockfile (`npm update <package>` or the documented equivalent), so `package.json` keeps its ranges. Where a parent's declared range excludes every fixed version (for example a parent pinned to `tar@^7` while the fix is `8.0.0`), do not force it: record the parent, its range, and the newest parent release whose range admits the fix, and leave that package for its own card. Verifiable property: `npm audit --json` no longer lists the bumped packages at high or critical; the build's steps, the client specs, `vm_smoke` and `npm run pack:dev` (which runs electron-builder, the main parent of `tar` and `cross-spawn`) all still pass.

**Verify first:** npm's documentation for `npm update` and how it treats transitive packages and `package-lock.json` (docs.npmjs.com/cli/commands/npm-update), and for `overrides` (do not use it in this card; record where it would be the only route). Each package's advisory page (the GHSA ids in `process/signal_reports/sprint-627-report.md`) for the fixed version. Cite the URLs.

## prerequisites

- 627 (closed): the advisory table.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/signal_reports/sprint-627-report.md` — the advisory table.
- `package.json` (read only; ranges stay as they are), `package-lock.json` (search it).
- `RUNBOOK-2026-11-12-project-r10.md` — chapter 5, steps 4–9 (the build, the specs, `vm_smoke`, `pack:runtime`, `pack:dev`).

## signal contract

### Emits

None from the card; the app's own emits are unchanged, which the build and specs show.

### Consumes

- `package-lock.json`.

### Invariants

- `package.json` unchanged.
- No `overrides`, no `--force`, no `npm audit fix --force`.
- No direct dependency changes version (electron and vite are their own cards).

## artifact contract

### Files created

- `process/signal_reports/sprint-629-report.md` — each package before and after, by parent path; any package left, with the parent and range that block it.

### Files modified

- `package-lock.json`.

### Content assertions

- `npm ls cross-spawn source-map-js tar undici` shows the fixed versions, or the report names the parent that holds a package back.

### Command exit codes

Logs to `runs/packaged/sprint-629-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- `npm audit --json` before and after: counts by severity, and the packages at high or critical.
- `npm ci`: exit 0 (the lockfile installs cleanly).
- `npx tsc --noEmit`, `npx tsc -p harness`, `npx tsc -p electron`, `npm run lint`, `npx vite build`: each exit 0. (`npm run build` stops at mypy on `server.py`, outside this card; run its other steps directly.)
- `npm run test:unit`: exit 0, 274 passed. `npm run test:unit:coverage`: exit 0.
- `npx tsx harness/vm_smoke.ts`: exit 0.
- `npm run pack:runtime` then `npm run pack:dev`: exit 0 (`pack:dev` runs `npm run build` first, which stops at mypy; if so, run electron-builder with the same arguments `pack:dev` passes it, after `npx vite build` and `npx tsc -p electron`, and record that).
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- The lockfile at `HEAD`.

### Expected log substrings

- `npm audit` after: none of the four packages at high or critical, or the report names what holds each back.
- electron-builder's log: the `.app` and `.dmg` written.

### Expected runtime signals

- None change.

### Expected screenshot / visual state

- None. These packages run at build and test time, not in the shipped app (`npm audit --omit=dev` reports none), so the build and packaging runs are the observation.

## done criteria

The four transitive packages are at fixed versions wherever their parents allow, the toolchain still builds, tests and packages the app, and anything held back is named with its blocking parent.

## notes

- Do not commit or push. Never run `npm audit fix`.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the advisory table and the build chapter.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable.
- [x] Observation contract present: the toolchain's runs.
- [x] Sprint sweet spot: one file (the lockfile); one concept.
