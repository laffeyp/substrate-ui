# Sprint 687 — record streams by path run through the window host

```yaml
---
id: 687
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, written 2026-12-05 from sequence r8)
---
```

## scope

`ElectronSubstrateClient.streamRecordByPath` goes over the pane's port; the window host opens `/api/records/by-path/events` through `requests.ts`, which already reproduces the by-path stream's `error` end (680). Delegate-child and run panes attach this way (inventory S01, S02). Verifiable property: 651's Golden Master by-path streams compare clean through the host, and a CDP probe sees no by-path `EventSource` from the page.

## prerequisites

- Stage 3 closed.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Electron and Node bridge mappings; the canonical home rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 4); `INVENTORY-2026-12-05-window-connections.md` (the rows this card moves).
- Built in stage 3: `electron/main.ts`, `electron/preload.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/pane_registry.ts`, `web/reveal.ts`.
- `harness/golden_master.ts`; `web/vm/session_controller.ts` `attachRecordRoot`.

## signal contract

### Emits

- `STREAM_ATTACHED`, `STREAM_RECONNECTING`, `RECORD_OPENED` (existing, same points).

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; a tag that gains its emit site leaves `unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows is unchanged; every moved request answers what it answered through Chromium.

## artifact contract

### Files created or modified

- `web/vm/electron_client.ts`, `electron/window_host/main.ts` (modified).

### Command exit codes

- `npm run build`, `npm run golden-master`, `npm run gate:window-trace` exit 0.

## observation contract

- The CDP probe: attach by path; no page `EventSource`; the window trace as before.

## done criteria

No record stream opens from the page.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the inventory rows and stage 3's code.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a third named where the host's side needs it).
