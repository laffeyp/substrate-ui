# Sprint 655 — characterization of the health probe, navigation filter and CSP

```yaml
---
id: 655
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 655)
---
```

## scope

Pin, in the Electron shell, what stage 8 changes: `pollHealth` (`electron/main.ts:680–697`) treats a 200 on `/` as up; `isExternal` (`:862–868`) opens any origin but the daemon's outside the app and blocks `will-navigate` to it; the CSP in `web/reveal.html:13` allows `'self'` connections only. Verifiable property: the gate passes today and fails when `isExternal` is planted to return false.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `electron/main.ts`; `web/reveal.html`; `harness/shakeout/csp_holds.ts` (pattern to follow).

## signal contract

### Emits

- The window's existing navigation and boot tags only.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `harness/shakeout/health_nav_characterization.ts` (created)
- `package.json` (modified: the gate joins `gates:electron`)

### Command exit codes

- `npm run build` returns 0.
- `npm run gates:electron` returns 0.

## observation contract

- The gate opens a link to an external origin and asserts it does not load in the window; asserts a `fetch` to another origin is blocked by the CSP.

## done criteria

Stage 8 can move the page and prove the filter and CSP unchanged.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
