# Sprint 711 — the Electron processes' code is linted

```yaml
---
id: 711
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (added 2026-12-05 from the open question of card 680)
---
```

## scope

The repository's ESLint configuration (`eslint.config.mjs`) covers `web/` and `harness/` only; `electron/` (main, preload, the window host and the service host) has no lint gate, and the hosts now carry the app's every request. Add `electron/**/*.ts` with the same rule set the rest of the TypeScript uses (type-aware, with `electron/tsconfig`), plus the bare-literal and complexity rules. Fix what it reports in the code; a finding left as a suppression names its reason. Baseline totals do not rise except for the new files' own entries, each named.

Verifiable property: `npx eslint electron` exits 0; `npm run build` runs it; a planted `any` and a planted floating promise in `electron/window_host/main.ts` each fail it.

## prerequisites

- Milestone 1 (closed).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` tail; `eslint.config.mjs`, `eslint-suppressions.json`, `electron/tsconfig.json`, `package.json` (`build`, `lint`); every file under `electron/`.

## signal contract

### Emits

None.

### Invariants

- No behaviour changes; `gates:electron` unchanged.

## artifact contract

### Files created or modified

- `eslint.config.mjs`, `eslint-suppressions.json` (if needed), and the `electron/` files the lint reports.

### Command exit codes

- `npm run build`, `npx eslint electron`, `npm run test:window-host`, `npm run test:request-deadlines`, `npm run gate:host-isolation` exit 0; each planted fault exits 1.

## observation contract

- The lint's finding count before and after, by rule.

## done criteria

Every TypeScript file the app runs is linted.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the configuration and the files.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (a lint gate over `electron/`; the fixes it forces are its content).
