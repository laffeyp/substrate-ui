# Sprint 678 — main forks the service host at start

```yaml
---
id: 678
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, written 2026-12-05 from sequence r7)
---
```

## scope

Create `electron/service_host/main.ts`: reads `process.parentPort`, keeps a table of window links, answers `ping`. In `electron/main.ts`, fork it once when `app` is ready, before the first window, with the same environment as the window hosts, and kill it at quit after the windows. Emit `SERVICE_HOST_STARTED` (pid, reason boot) and `SERVICE_HOST_STOPPED` (pid, reason app_quit or exited). Nothing moves into it yet. Verifiable property: one service-host process exists from boot to quit, and ⌘Q still quits within card 658's one-window baseline (1197 ms p90).

## prerequisites

- 677.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the bridge mappings "Electron 44.9.1: utility processes and ports" and "Node 24.22.0: `http` over a Unix socket", and the canonical home rows for `electron/window_host/`, `electron/service_host/`, `web/vm/electron_client.ts`); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md` ("Two kinds of host process", "How a host connects to the daemon") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md` (stage 3).
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and the prototype files it names (`main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`): the measured shape this card builds in the app.
- `electron/main.ts` whole; `process/planning/2026-12-04-connection-architecture-refactor/BASELINES-2026-12-04-connection.md`.

## signal contract

### Emits

- `SERVICE_HOST_STARTED` (pid, reason)
- `SERVICE_HOST_STOPPED` (pid, reason)

### Invariants

- No tag outside `web/vm/signals/versions/current.json` (0.77); a tag that gains its emit site leaves `web/vm/signals/unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows today is unchanged except where the scope names an addition.

## artifact contract

### Files created or modified

- `electron/service_host/main.ts` (created).
- `electron/main.ts` (modified).

### Command exit codes

- `npm run build` and `npm run signals` exit 0.
- `npm run gate:window-trace` exits 0.

## observation contract

- Dev app: one service-host process from boot; ⌘Q ends it; quit time against 658's baseline.

## done criteria

The app has its one shared host process.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the prototype's measured shape and the bridge mappings.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
