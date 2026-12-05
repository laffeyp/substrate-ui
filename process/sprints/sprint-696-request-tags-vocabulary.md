# Sprint 696 — the request tags name window requests, and their notes match the code

```yaml
---
id: 696
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 692)
---
```

## scope

Card 692 left four vocabulary gaps. (1) `REQUEST_TIMED_OUT` and `REQUEST_CANCELLED` require `pane_id`, so a window-link request (the editor's, the sign-in card's, the bars') that times out or is cancelled writes no tag. Bump the vocabulary: `pane_id` optional, `window_id` added, one of the two required; `web/vm/window_link.ts` writes both tags for its own requests, with `window_id`. (2) Both tags' `emit_site` says `electron/window_host/requests.ts (planned stage 3)`; they are written by `web/vm/electron_client.ts` and now `window_link.ts`. (3) `PORT_OPENED`/`PORT_CLOSED` notes say `window_id` is for service-host ports only; card 689 uses it for the window-level link. (4) `route_family` has no name for a path outside the closed set, so `web/vm/route_family.ts` files it under `session`; add `other` and classify unknown paths there. The reasons `window_closed` and `superseded`: state in the notes who writes each (main's host stop for a window close; nothing supersedes today) or remove `superseded` if nothing can emit it.

Verifiable property: a window-link request with a 1 s deadline against a held route writes `REQUEST_TIMED_OUT` with `window_id` and no `pane_id`; `npm run signals` passes; the window trace matches its fixture.

## prerequisites

- 692.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first; the kit's vocabulary-bump rules.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` tail.
- `web/vm/signals/versions/current.json` and how a bump is made (the last bump's commit); `web/vm/route_family.ts`, `web/vm/window_link.ts`, `web/vm/electron_client.ts`.

## signal contract

### Emits

- `REQUEST_TIMED_OUT`, `REQUEST_CANCELLED` (window_id, route_family, …) from `web/vm/window_link.ts`.

### Invariants

- A minor bump; no tag removed unless nothing can emit it.

## artifact contract

### Files created or modified

- The vocabulary files the bump touches; `web/vm/window_link.ts`, `web/vm/route_family.ts` (modified).

### Command exit codes

- `npm run build`, `npm run signals`, `npm run test:request-deadlines`, `npm run gate:window-trace` exit 0.

## observation contract

- The probe's trace line for a window-link timeout.

## done criteria

Every request the window makes that times out or is cancelled leaves a tag in the trace.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the vocabulary and the writers.
- [x] Emits from the bumped vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (the request tags).
