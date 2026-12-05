# Sprint 677 — main forks a window host per window

```yaml
---
id: 677
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, written 2026-12-05 from sequence r7)
---
```

## scope

Create `electron/window_host/main.ts`, the window host's entry: it reads `process.parentPort`, keeps a table of pane links, and answers a `ping` on each with a `pong` (the skeleton the later cards fill). In `electron/main.ts`, fork one with `utilityProcess.fork` when a window is created (the `serviceName` names the window id), passing the environment the daemon's child gets from `STORE_ENV` (`main.ts:370–371`), and kill it when the window closes. Emit `WINDOW_HOST_STARTED` (window_id, pid, reason created) on its `spawn` event and `WINDOW_HOST_STOPPED` (window_id, pid, reason window_closed, app_quit or exited) on its `exit` event. Add the entry to `tsconfig` for `electron/` so it compiles into `dist-main/`, and confirm `electron-builder.config.js`'s files include it in the packaged app. No window behaviour changes: the window does not talk to its host yet. Verifiable property: with four windows open, `ps` shows four window-host processes whose `serviceName` carries each window's id, and closing one window ends exactly its host.

## prerequisites

- 674 (built). Stage 2a closed.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the bridge mappings "Electron 44.9.1: utility processes and ports" and "Node 24.22.0: `http` over a Unix socket", and the canonical home rows for `electron/window_host/`, `electron/service_host/`, `web/vm/electron_client.ts`); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md` ("Two kinds of host process", "How a host connects to the daemon") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md` (stage 3).
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and the prototype files it names (`main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`): the measured shape this card builds in the app.
- `electron/main.ts` whole; `electron-builder.config.js`; `tsconfig.electron.json` or the electron tsconfig the build uses.

## signal contract

### Emits

- `WINDOW_HOST_STARTED` (window_id, pid, reason)
- `WINDOW_HOST_STOPPED` (window_id, pid, reason)

### Invariants

- No tag outside `web/vm/signals/versions/current.json` (0.77); a tag that gains its emit site leaves `web/vm/signals/unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows today is unchanged except where the scope names an addition.

## artifact contract

### Files created or modified

- `electron/window_host/main.ts` (created).
- `electron/main.ts` (modified): fork on window create, kill on close, the two tags. A build-config line for the new entry, if needed, is named in the report.

### Command exit codes

- `npm run build` exits 0; `npm run signals` exits 0.
- `npm run gate:window-trace` exits 0 (the window says the same thing).

## observation contract

- Open four windows in the dev app from source; `ps` lists four window-host processes; close one; one host ends; the window trace shows the matching `WINDOW_HOST_STARTED` and `WINDOW_HOST_STOPPED`.

## done criteria

Every window has its own host process, started and stopped with it.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the prototype's measured shape and the bridge mappings.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
