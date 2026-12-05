# Sprint 660 — bridge mappings for utility processes, ports and Node http; canonical homes (round 2)

```yaml
---
id: 660
status: pending
phase: connection refactor stage 2
pass_kind: bridge
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md
---
```

## scope

Read from the installed `node_modules/electron/electron.d.ts` and the Node `http` documentation for the bundled Node version the exact signatures of: `utilityProcess.fork` (options `serviceName`, `env`, `stdio`), `UtilityProcess` events and `kill`, `MessageChannelMain`, `MessagePortMain` (`postMessage`, `start`, `close`, events), `webContents.postMessage`, `ipcRenderer` port receipt in a preload, and Node `http.request` with `socketPath`, `http.Agent` (`maxSockets` default, `keepAlive`), `AbortSignal` on a request. Write them as bridge mappings in `WORKING_AGREEMENT.md` with file and line or document anchor. Add canonical-home rows for `electron/window_host/`, `electron/service_host/` and `web/vm/electron_client.ts`. Verifiable property: every Electron signature greps out of the installed `electron.d.ts`; every Node one cites its documentation section.

## prerequisites

- none (batch MP installed Electron 44.9.1).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- `node_modules/electron/electron.d.ts`; the `External SDK bridge mappings` section of `WORKING_AGREEMENT.md`.

## signal contract

### Emits

None new unless the scope names one; any tag is from `web/vm/signals/versions/current.json`.

### Invariants

- No tag outside the locked vocabulary; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`.

## artifact contract

### Files created or modified

- `WORKING_AGREEMENT.md`.

### Command exit codes

- One grep per Electron signature against `node_modules/electron/electron.d.ts` exits 0.

## observation contract

- Not applicable: a bridge card that writes no code.

## done criteria

Stages 2a and 3 are written against the installed APIs.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code the card measures or changes.
- [x] No tag outside the vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
