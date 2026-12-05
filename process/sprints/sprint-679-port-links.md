# Sprint 679 — a port per link, posted only to windows main created

```yaml
---
id: 679
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, written 2026-12-05 from sequence r7)
---
```

## scope

In `electron/main.ts`, for each pane in a window create a `MessageChannelMain` to that window's host, and one per window to the service host; post one end to the host with `postMessage(msg, [port])` and the other to the window with `webContents.postMessage(channel, meta, [port])`, only to a `webContents` main created (checked against main's own window table, as the Electron checklist's IPC-sender gap requires). In `electron/preload.ts`, receive the port and hand it to the page with `window.postMessage({ hostPort: meta }, '*', event.ports)` (prototype RESULTS §6: the only route that works into a sandboxed, context-isolated page). Main learns of a pane through the window's existing IPC; the preload exposes nothing new to `contextBridge`. Emit `PORT_OPENED` and `PORT_CLOSED` (host, reason, pane_id or window_id). Verifiable property: each pane's page receives exactly one port to its window host and each window one to the service host; a ping over each returns; a `webContents` main did not create receives none.

## prerequisites

- 678.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the bridge mappings "Electron 44.9.1: utility processes and ports" and "Node 24.22.0: `http` over a Unix socket", and the canonical home rows for `electron/window_host/`, `electron/service_host/`, `web/vm/electron_client.ts`); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` ("Two kinds of host process", "How a host connects to the daemon") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 3).
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and the prototype files it names (`main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`): the measured shape this card builds in the app.
- `electron/preload.ts` whole; the Electron checklist review.

## signal contract

### Emits

- `PORT_OPENED` (host, reason, pane_id or window_id)
- `PORT_CLOSED` (host, reason, pane_id or window_id)

### Invariants

- No tag outside `web/vm/signals/versions/current.json` (0.77); a tag that gains its emit site leaves `web/vm/signals/unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows today is unchanged except where the scope names an addition.

## artifact contract

### Files created or modified

- `electron/main.ts` (modified).
- `electron/preload.ts` (modified).

### Command exit codes

- `npm run build` and `npm run signals` exit 0.
- `npm run gate:window-trace` and `npx tsx harness/shakeout/electron_security.ts` exit 0.

## observation contract

- Dev app, two windows, three panes: the page's ports by `window.__vm` or a debug read; pings answered; the trace's `PORT_OPENED` count equals the links. The Electron checklist review (`process/planning/2026-12-03-analysis-tooling/REVIEW-2026-12-04-electron-security-checklist.md`) is redone as a new round, because `main.ts` and `preload.ts` changed.

## done criteria

Every pane can talk to its window's host, and every window to the service host, with no network.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the prototype's measured shape and the bridge mappings.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
