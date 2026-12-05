# Sprint 692 — every request has a deadline and a pane's close cancels its requests

```yaml
---
id: 692
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, written 2026-12-05 from sequence r8)
---
```

## scope

The window host emits `REQUEST_TIMED_OUT` (pane_id, route_family, deadline_ms) and `REQUEST_CANCELLED` (pane_id, route_family, reason) through the window's trace (the host posts them on the link; the page writes them as it writes its own signals), and both leave `unemitted.json`. A pane's close (`paneLink close`) and a window's close cancel every request and stream that pane or window holds. Card 673's gate is retargeted as its header says (`seen`, `ended`, `occupancy` read the host's trace) and must pass. Verifiable property: `npm run gate:close-cancel` exits 0, and with `DEADLINE_MS=5000` a held request writes `REQUEST_TIMED_OUT`.

Two constraints card 688 found. A request to a dead daemon is retried until its deadline, and with no deadline that is forever, where today it fails at once: set a default deadline per route family (the held turn POST and `/language` keep none, and their long waits are named in the Signal Report), and fail a request at once when the daemon's socket is gone (`ENOENT`), as 680 already does. Closing a pane must not cancel a request the close itself sends: `App.tsx` `closePaneNow` posts `/end` and drops the pane in the same tick, so cancellation on close is per route (a `/end`, and any POST that ends or changes a session, completes; reads and streams are cancelled); state the rule and the routes in the Signal Report.

Also: a window-link request queued in `web/vm/window_link.ts` before the window's port arrives is invisible to card 695's tracker and to any deadline. Start its deadline when the caller makes the call, not when it is posted, and make the queue observable to the tracker (a hook the tracker can wrap), so a request stuck in the queue is named and times out.

## prerequisites

- 691.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Electron and Node bridge mappings; the canonical home rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 4); `INVENTORY-2026-12-05-window-connections.md` (the rows this card moves).
- Built in stage 3: `electron/main.ts`, `electron/preload.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/pane_registry.ts`, `web/reveal.ts`.
- `harness/shakeout/close_and_cancel.ts` whole.

## signal contract

### Emits

- `REQUEST_TIMED_OUT` (pane_id, route_family, deadline_ms); `REQUEST_CANCELLED` (pane_id, route_family, reason).

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; a tag that gains its emit site leaves `unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows is unchanged; every moved request answers what it answered through Chromium.

## artifact contract

### Files created or modified

- `electron/window_host/main.ts`, `web/vm/electron_client.ts` (modified); `harness/shakeout/close_and_cancel.ts` (retargeted).

### Command exit codes

- `npm run build`, `npm run signals`, `npm run gate:close-cancel` (both turn modes) exit 0.

## observation contract

- The gate's verdict table; the two tags in the window trace.

## done criteria

No request outlives its pane or its deadline.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the inventory rows and stage 3's code.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a third named where the host's side needs it).
