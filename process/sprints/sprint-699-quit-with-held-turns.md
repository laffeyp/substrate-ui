# Sprint 699 — quit takes under 3 s while turns are held

```yaml
---
id: 699
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 675)
---
```

## scope

`gate:budget` with turns from the window (`BUDGET_TURNS=window`) fails one step: quit took 40.2 s against a 3 s bound, with 7 turn POSTs held. It fails the same on the commit before card 675. Find the mechanism by reading (the quit path in `electron/main.ts`, the hosts' stop, `requests.ts`'s held lane, and the daemon's shutdown with turns in flight), not by loops; state it; fix it at its cause. Verifiable property: `BUDGET_TURNS=window npm run gate:budget` passes its quit step under 3 s with 7 or more turns held, and `gate:close-cancel` still passes.

## prerequisites

- 675 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` ("Host pool size (sprint 675)"); `BLACKBOARD.md` tail, card 675's entry.
- `electron/main.ts` (quit, `stopWindowHost`, `release`); `electron/window_host/main.ts`; `electron/window_host/requests.ts`; `server.py` shutdown; `harness/shakeout/connection_budget.ts`.

## signal contract

### Emits

- Existing quit tags (`APP_QUIT_*`) at the same points.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; no status or tag compared as a bare string.

## artifact contract

### Files created or modified

- Named in the Signal Report once the cause is known (at most two source files).

### Command exit codes

- `BUDGET_TURNS=window npm run gate:budget`, `npm run gate:budget`, `npm run gate:close-cancel` exit 0.

## observation contract

- The quit's timeline from main.jsonl and the daemon's trace, before and after.

## done criteria

Quitting is fast whatever the panes are doing.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code and the failing gate.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
