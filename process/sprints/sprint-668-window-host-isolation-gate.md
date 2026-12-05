# Sprint 668 — end-to-end test: one window host's death harms no other window

```yaml
---
id: 668
status: pending
phase: connection refactor stage 3
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, written 2026-12-05 from sequence r7)
---
```

## scope

In the Electron shell from source: two windows, each with two streaming panes and an editor working. Kill window 1's host, first with SIGTERM and then, in a second phase, SIGKILL. Assert: window 2's streams keep their cadence (no gap between envelopes over 500 ms around the kill), its editor reads keep answering within 5 s, window 1's panes draw `STREAM_RECONNECTING` and resume by `since_seq` with no gap and no duplicate within 5 s, and the trace holds `WINDOW_HOST_STOPPED` then `WINDOW_HOST_STARTED` (restarted) for window 1 only. Then kill the service host and assert every window recovers its service link. Verifiable property: the gate passes after 682, and fails if main is planted to restart all hosts on one host's death.

## prerequisites

- 682.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the bridge mappings "Electron 44.9.1: utility processes and ports" and "Node 24.22.0: `http` over a Unix socket", and the canonical home rows for `electron/window_host/`, `electron/service_host/`, `web/vm/electron_client.ts`); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` ("Two kinds of host process", "How a host connects to the daemon") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 3).
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and the prototype files it names (`main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`): the measured shape this card builds in the app.
- `harness/shakeout/lib/window_load.ts`, `harness/shakeout/four_windows_load.ts`.

## signal contract

### Emits

- Reads `WINDOW_HOST_*`, `SERVICE_HOST_*`, `PORT_*`, `STREAM_*`.

### Invariants

- No tag outside `web/vm/signals/versions/current.json` (0.77); a tag that gains its emit site leaves `web/vm/signals/unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows today is unchanged except where the scope names an addition.

## artifact contract

### Files created or modified

- `harness/shakeout/window_host_isolation.ts` (created).
- `package.json` (modified): `gate:host-isolation`, and the gate joins `gates:electron`.

### Command exit codes

- `npm run gate:host-isolation` exits 0; with the planted fault, 1.

## observation contract

- The gate's output: per window, envelope gaps around each kill, the reconnect time, seq continuity, and the trace's host tags.

## done criteria

Milestone 1's isolation claim has its gate.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the prototype's measured shape and the bridge mappings.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
