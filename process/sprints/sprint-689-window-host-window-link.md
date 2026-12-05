# Sprint 689 — each window gets a link to its own host for window-level requests

```yaml
---
id: 689
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, written 2026-12-05 from sequence r8)
---
```

## scope

The editor, the sign-in card and the bars make requests that belong to the window, not to a pane (`web/vm/daemon.ts` callers). In `electron/main.ts`, post each window one port to its window host at page load (as 679 posts the service link), with 679's sender checks; in `electron/window_host/main.ts`, accept `{type:"window", window}` and serve requests and streams on it as on a pane link. A window-level link closes on navigation and window close and is re-posted after a host restart (682's path). Verifiable property: each window's page receives exactly one window-level port to its own host; it answers a ping; after a host kill it is re-posted.

## prerequisites

- 688.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Electron and Node bridge mappings; the canonical home rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 4); `INVENTORY-2026-12-05-window-connections.md` (the rows this card moves).
- Built in stage 3: `electron/main.ts`, `electron/preload.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/pane_registry.ts`, `web/reveal.ts`.
- `runs/packaged/sprint-679-20261205T083229/probe.ts` (method).

## signal contract

### Emits

- `PORT_OPENED`, `PORT_CLOSED` (host window_host, window_id).

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; a tag that gains its emit site leaves `unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows is unchanged; every moved request answers what it answered through Chromium.

## artifact contract

### Files created or modified

- `electron/main.ts`, `electron/window_host/main.ts` (modified).

### Command exit codes

- `npm run build`, `npm run gate:host-isolation`, `npm run gate:window-trace` exit 0.

## observation contract

- A probe: two windows; one window-level port each; ping; kill one host; re-posted.

## done criteria

Window-level requests have a door into their own window's host.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the inventory rows and stage 3's code.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a third named where the host's side needs it).
