# Sprint 660 — bridge mappings for utilityProcess and MessagePorts; canonical homes

```yaml
---
id: 660
status: superseded by r2
phase: connection refactor stage 2
pass_kind: bridge
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 660)
---
```

## scope

Read from `node_modules/electron/electron.d.ts` (the installed version after `npm ci`) and the Electron documentation for that version the exact signatures of `utilityProcess.fork` (options incl. `serviceName`, `env`, `stdio`), `UtilityProcess` events, `MessageChannelMain`, `MessagePortMain` (`postMessage`, `start`, `close`, events) and `webContents.postMessage`; write them as a bridge mapping in `WORKING_AGREEMENT.md` with file and line. Add canonical-home rows for `electron/record_host/` and `web/vm/electron_client.ts`. Verifiable property: every signature in the mapping greps out of the installed `electron.d.ts`.

## prerequisites

- batch MP (`npm ci`).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `node_modules/electron/electron.d.ts`; the `External SDK bridge mappings` section of `WORKING_AGREEMENT.md`.

## signal contract

### Emits

None.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `WORKING_AGREEMENT.md` (modified)

### Command exit codes

- A grep per signature against `node_modules/electron/electron.d.ts` returns 0.

## observation contract

- Not applicable: a bridge card that writes no code.

## done criteria

Stage 2a and 3 author against the installed API, not memory.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
