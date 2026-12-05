# Sprint 682 — a window host's death touches only its window; the pane reconnects

```yaml
---
id: 682
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, written 2026-12-05 from sequence r7)
---
```

## scope

In `electron/main.ts`: on a window host's `exit` while its window lives, fork a new host for that window only, post new ports to its panes, and emit `WINDOW_HOST_STOPPED` (reason exited or crashed) then `WINDOW_HOST_STARTED` (reason restarted); on the service host's exit, restart it and re-post every window's service port. In `web/vm/electron_client.ts`: the pane's port `close` event (prototype RESULTS §3: the only signal the window gets) ends the stream with an error, so the controller's existing `handleStreamError` draws `STREAM_RECONNECTING` and resumes with `since_seq` on the new port. This is new behaviour on a live stream (card 656: today a live stream that loses its connection draws nothing); it is an addition with its own trace, recorded in the Signal Report. Verifiable property: killing window 1's host (SIGTERM and SIGKILL) leaves window 2 streaming at its cadence, and window 1's pane shows `STREAM_RECONNECTING` and resumes with no gap and no duplicate seq.

## prerequisites

- 681.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the bridge mappings "Electron 44.9.1: utility processes and ports" and "Node 24.22.0: `http` over a Unix socket", and the canonical home rows for `electron/window_host/`, `electron/service_host/`, `web/vm/electron_client.ts`); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md` ("Two kinds of host process", "How a host connects to the daemon") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md` (stage 3).
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and the prototype files it names (`main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`): the measured shape this card builds in the app.
- `electron/main.ts` whole; `web/vm/session_controller.ts` `handleStreamError`.

## signal contract

### Emits

- `WINDOW_HOST_STOPPED`, `WINDOW_HOST_STARTED` (reason restarted), `SERVICE_HOST_STOPPED`, `SERVICE_HOST_STARTED`, `STREAM_RECONNECTING` on a host's death.

### Invariants

- No tag outside `web/vm/signals/versions/current.json` (0.77); a tag that gains its emit site leaves `web/vm/signals/unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows today is unchanged except where the scope names an addition.

## artifact contract

### Files created or modified

- `electron/main.ts` (modified).
- `web/vm/electron_client.ts` (modified).

### Command exit codes

- `npm run build` exits 0; `npm run gate:window-trace` exits 0.

## observation contract

- Card 668's gate, once written, is this card's proof; until then, the dev app with two windows and a kill by pid.

## done criteria

A host that dies takes only its own window's streams with it, and they come back by themselves.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the prototype's measured shape and the bridge mappings.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
