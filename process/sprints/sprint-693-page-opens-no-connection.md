# Sprint 693 — the page cannot open a connection

```yaml
---
id: 693
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, written 2026-12-05 from sequence r8)
---
```

## scope

Set the window's CSP to `connect-src 'none'` (`web/reveal.html`) and tighten the lint rule so `fetch` and `EventSource` are forbidden everywhere under `web/` except `web/vm/client.ts`'s `BrowserSubstrateClient` (kept for vm_smoke and axis A, which run outside Electron). `harness/shakeout/csp_holds.ts` asserts a `fetch` from the window is refused. Verifiable property: the CSP refuses a planted page `fetch`, and every gate in `gates:electron` passes.

## prerequisites

- 692; 675 (pool sized).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Electron and Node bridge mappings; the canonical home rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 4); `INVENTORY-2026-12-05-window-connections.md` (the rows this card moves).
- Built in stage 3: `electron/main.ts`, `electron/preload.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/pane_registry.ts`, `web/reveal.ts`.
- `web/reveal.html`, `eslint.config.mjs`, `harness/shakeout/csp_holds.ts`, `harness/shakeout/health_nav_characterization.ts` (its CSP pins change with this card: state it).

## signal contract

### Emits

- None new.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; a tag that gains its emit site leaves `unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows is unchanged; every moved request answers what it answered through Chromium.

## artifact contract

### Files created or modified

- `web/reveal.html`, `eslint.config.mjs` (modified); `harness/shakeout/csp_holds.ts` (modified).

### Command exit codes

- `npm run build`, `npx tsx harness/shakeout/csp_holds.ts` exit 0.

## observation contract

- The CSP refusal; the lint rule catching a planted `fetch` in `web/app/`.

## done criteria

The window opens no connection, by rule and at run time.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the inventory rows and stage 3's code.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a third named where the host's side needs it).
