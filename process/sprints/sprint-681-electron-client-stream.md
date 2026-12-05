# Sprint 681 — the walking skeleton: a newly attached pane streams through its window host

```yaml
---
id: 681
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, written 2026-12-05 from sequence r7)
---
```

## scope

Create `web/vm/electron_client.ts`: `ElectronSubstrateClient` implements `SubstrateClient.streamRecord` over the pane's port (the window host runs it through 680's `requests.ts`); `fetchJson` and `streamRecordByPath` delegate to `BrowserSubstrateClient` until stage 4. In the Electron shell a newly attached pane's controller is built with `ElectronSubstrateClient`; `vm_smoke.ts` and the axis-A harness keep `BrowserSubstrateClient`. `STREAM_ATTACHED` and `STREAM_CLOSED` fire at the same points as today. Verifiable property: 651's Golden Master compare is clean for a pane attached through its host, and card 656's window trace matches.

## prerequisites

- 679, 680.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the bridge mappings "Electron 44.9.1: utility processes and ports" and "Node 24.22.0: `http` over a Unix socket", and the canonical home rows for `electron/window_host/`, `electron/service_host/`, `web/vm/electron_client.ts`); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md` ("Two kinds of host process", "How a host connects to the daemon") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md` (stage 3).
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and the prototype files it names (`main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`): the measured shape this card builds in the app.
- `web/vm/client.ts`, `web/vm/daemon.ts`, `web/vm/session_controller.ts` (`attachStream`, `handleStreamError`), the design canon rows of `WORKING_AGREEMENT.md` (hard rule 8).

## signal contract

### Emits

- `STREAM_ATTACHED`, `STREAM_CLOSED` (existing, same points).

### Invariants

- No tag outside `web/vm/signals/versions/current.json` (0.77); a tag that gains its emit site leaves `web/vm/signals/unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows today is unchanged except where the scope names an addition.

## artifact contract

### Files created or modified

- `web/vm/electron_client.ts` (created).
- The one site that chooses a pane's client (named in the report; `web/app/App.tsx` or `web/vm/pane_registry.ts`) (modified).

### Command exit codes

- `npm run build` exits 0; `npm run golden-master` exits 0 through the host; `npm run gate:window-trace` exits 0.

## observation contract

- Dev app: attach a session in a new pane; no `EventSource` for it in the window's network events; the transcript draws as before.

## done criteria

One pane's record stream comes through its window host, envelope for envelope as today.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the prototype's measured shape and the bridge mappings.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
