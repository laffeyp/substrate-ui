# Sprint 657 — a gate for the six-connection budget, failing today

```yaml
---
id: 657
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 657)
---
```

## scope

Port `process/planning/2026-11-30-connection-architecture/repro/repro_budget.cjs` into an Electron-shell gate: attach six session panes to running sessions and open the editor; assert a file read settles within 5 s. It fails today because six record streams hold Chromium's six per-origin slots. The gate runs in an expected-to-fail mode until milestone 1 and reports the reason (the read stays pending). Verifiable property: today it reports the read pending with six streams open; with five panes it passes.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `process/planning/2026-11-30-connection-architecture/repro/repro_budget.cjs`, `server_pool.py`.

## signal contract

### Emits

- Reads `STREAM_ATTACHED` ×6 and the editor's read tags.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `harness/shakeout/connection_budget.ts` (created)
- `package.json` (modified: `gate:budget` script, not in `gates:electron` until milestone 1)

### Command exit codes

- `npm run build` returns 0.
- `npm run gates:electron` returns 0.
- `npm run gate:budget` exits 1 with the stated reason; with `BUDGET_PANES=5`, exits 0.

## observation contract

- As in command exit codes; the log names the pending request URL.

## done criteria

Milestone 1 has a test that turns green.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
