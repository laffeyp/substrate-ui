# Sprint 688 — the controller's requests run through the window host, and answers land in their own pane

```yaml
---
id: 688
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, written 2026-12-05 from sequence r8)
---
```

## scope

`ElectronSubstrateClient.fetchJson` goes over the pane's port; the window host runs it with `requests.ts` (deadline from `FetchOpts.timeoutMs` or the default) and posts the typed result; the client maps it to the `{ok, data}` / `{ok:false, detail}` shape `BrowserSubstrateClient` returns today, status and detail text included. A late answer lands in the pane that sent it, by construction (card 672 saw today's late deep-link answer bind the focused pane). Covers the 29 `fetchJson` call sites (inventory C01–C29), including the held turn POST, which now holds a host connection, not a Chromium one. Verifiable property: card 672's gate (`npm run gate:controls-load`) shows every row answered within its bound at six streaming panes in node mode, and a probe shows a late answer to pane 2 landing in pane 2 while pane 1 has focus.

## prerequisites

- 687.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Electron and Node bridge mappings; the canonical home rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 4); `INVENTORY-2026-12-05-window-connections.md` (the rows this card moves).
- Built in stage 3: `electron/main.ts`, `electron/preload.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/pane_registry.ts`, `web/reveal.ts`.
- `web/vm/client.ts` (`FetchOpts`, `BrowserSubstrateClient.fetchJson`); `harness/shakeout/controls_load.ts`.

## signal contract

### Emits

- None new; the controller's existing tags at the same points.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; a tag that gains its emit site leaves `unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows is unchanged; every moved request answers what it answered through Chromium.

## artifact contract

### Files created or modified

- `web/vm/electron_client.ts`, `electron/window_host/main.ts` (modified).

### Command exit codes

- `npm run build`, `npm run test:unit`, `npx tsx harness/vm_smoke.ts`, `npm run gate:window-trace` exit 0; `npm run gate:controls-load` exits 0 at its default six panes (node turns).

## observation contract

- The probe: a slow answer to a pane without focus lands in that pane; the controls gate's verdict table.

## done criteria

Every request a pane's controller makes goes through its window's host.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the inventory rows and stage 3's code.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a third named where the host's side needs it).
