# Sprint 712 — architecture

```yaml
---
id: 712
status: pending
phase: connection refactor stage 5
pass_kind: the file service in the service host, and the shared watch
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 5, written 2026-12-05 from sequence r8)
---
```

## scope

- Milestone 1 (closed).

## prerequisites

The Wave 0 carry for stage 5. (1) The path: a window-level file request goes page → window link → window host → the service host, over a port between each window host and the service host that `electron/main.ts` creates per window (as card 679 creates the page's links; re-created when either host restarts, card 682's path). The window host forwards file requests by route family (`files`, `diff`, plus `/search`, `/replace`) once a route is moved, and keeps sending the rest to the daemon; one table in the window host names which routes are moved (Strangler Fig). (2) The first route group: the watch, as one `fs.watch` (recursive, macOS FSEvents) per workspace in the service host, shared by every subscribing window, with the daemon watch's exact event shapes (`ready`, change events, `: ping` comments, ends) and its ignore rules (read them from `_session_files_watch`); an `events` stream to the page as card 691 built. (3) A parity harness `harness/file_service_parity.ts` that runs card 652's cases for a route against the daemon and against the service host and compares answers byte for byte; every later stage-5 card adds its routes to it. Verifiable property: the watch parity cases pass; two windows watching one workspace share one `fs.watch` (counted); the editor's tree refreshes on a change (`npm run gate:daemon-events`) with no daemon `/files/watch` request.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail (the 2026-12-05 entry settling the twelve open questions binds stage 5's search card).
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` ("Two kinds of host process", "The standard implementation") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 5).
- `server.py`: the file routes and `_session_files_watch` (grep `/files`, `/file`, `/lines`, `/bytes`, `/diff`, `/search`, `/replace`, `/find`); `tests/test_file_routes_characterization.py` (card 652) whole.
- `electron/service_host/main.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `electron/main.ts` (links), `web/vm/window_link.ts`, `web/vm/route_family.ts`.

## signal contract

### Emits

- Existing file tags (`FILES_LISTED`, `FILE_READ`, `FILES_SEARCHED`, `FILES_WATCH_*`, `FILE_WRITTEN` and their kin), written by the service host through the trace instead of the daemon, same names and payloads; an `emit_site` change is a typed proposal and a vocabulary patch bump in this card.

### Invariants

- Behaviour preserved (TECHNIQUES.md #43): every answer byte-equal to the daemon's for the same request, error statuses and texts included.
- No tag outside the vocabulary; no status compared as a bare string; the shipped CSP stays enforced.

## artifact contract

### Files created or modified

- 711 may run beside it (no Electron overlap until 711's last gate).

### Command exit codes

- `npm run build` exits 0; the card's parity test exits 0 with every case of card 652's characterization for its routes run against both the daemon and the service host; - `electron/main.ts` (the window-host–service-host link), `electron/service_host/files.ts` (created: the watch), `electron/window_host/main.ts` (forwarding table), `harness/file_service_parity.ts` (created), `package.json` (`test:file-parity`); a canonical-home row for `electron/service_host/files.ts`.

## observation contract

- The parity table (route, case, daemon answer hash, service-host answer hash); the editor gates named above, and a probe showing no daemon request for the moved routes while the editor uses them (card 697's relay).

## done criteria

`npm run test:file-parity`, `npm run gate:daemon-events`, `npm run gate:host-isolation` (a service-host kill re-links), `npm run gate:write-rate` exit 0.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the daemon routes, card 652 and both hosts.
- [x] Existing tags; emit_site moves proposed.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (one route group).
