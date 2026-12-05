# Sprint 690 — daemonFetch runs through the window's host

```yaml
---
id: 690
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, written 2026-12-05 from sequence r8)
---
```

## scope

`web/vm/daemon.ts` `daemonFetch` sends each request on the window-level port and returns a `Response` built from the host's answer (status, headers the callers read, body), so the 24 call sites (inventory D01–D24) are unchanged. Deadlines from the caller's `AbortSignal` if given, else the default; the caller's abort cancels the host request. Outside Electron it stays `fetch` (vm_smoke, axis A). Verifiable property: card 652's file-route characterization still passes through the daemon, card 669's gate (`npm run gate:write-rate`) passes at three panes in node mode, and a CDP probe sees no editor request from the page.

## prerequisites

- 689.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Electron and Node bridge mappings; the canonical home rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 4); `INVENTORY-2026-12-05-window-connections.md` (the rows this card moves).
- Built in stage 3: `electron/main.ts`, `electron/preload.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/pane_registry.ts`, `web/reveal.ts`.
- Every `daemonFetch` caller; `harness/shakeout/write_rate.ts`.

## signal contract

### Emits

- None new.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; a tag that gains its emit site leaves `unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows is unchanged; every moved request answers what it answered through Chromium.

## artifact contract

### Files created or modified

- `web/vm/daemon.ts` (modified); a small page-side port module beside `electron_client.ts` if `daemon.ts` needs one (named in the report).

### Command exit codes

- `npm run build`, `npm run test:unit`, `npm run gate:window-trace`, `npm run gate:write-rate` exit 0.

## observation contract

- The CDP probe; `gate:write-rate`'s rates (requests per write unchanged from card 669: 2.5).

## done criteria

The editor, sign-in card and bars make no request from the page.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the inventory rows and stage 3's code.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a third named where the host's side needs it).
