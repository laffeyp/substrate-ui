# Sprint 683 — stage 3 integration: the hosts carry one pane's stream end to end

```yaml
---
id: 683
status: closed-partial
phase: connection refactor stage 3
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, written 2026-12-05 from sequence r7)
---
```

## scope

Run stage 3's done-when in full (sequence r7): a pane attached through its window host receives the Golden Master sequence for every committed record; the `STREAM_*` trace matches 656's, with 682's reconnect stated as the one addition; killing a window host yields `STREAM_RECONNECTING` and recovery in that window only (668); ⌘Q within card 658's one-window baseline and four-window re-measure; `gates:electron` exits 0; the Electron checklist review redone (679's new round). Write the results, with the measured numbers, as `process/planning/2026-12-04-connection-architecture-refactor/STAGE3-2026-12-05-integration.md`.

## prerequisites

- 677 to 682, 668.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the bridge mappings "Electron 44.9.1: utility processes and ports" and "Node 24.22.0: `http` over a Unix socket", and the canonical home rows for `electron/window_host/`, `electron/service_host/`, `web/vm/electron_client.ts`); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` ("Two kinds of host process", "How a host connects to the daemon") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 3).
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and the prototype files it names (`main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`): the measured shape this card builds in the app.


## signal contract

### Emits

- Reads everything stage 3 emits.

### Invariants

- No tag outside `web/vm/signals/versions/current.json` (0.77); a tag that gains its emit site leaves `web/vm/signals/unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows today is unchanged except where the scope names an addition.

## artifact contract

### Files created or modified

- `process/planning/2026-12-04-connection-architecture-refactor/STAGE3-2026-12-05-integration.md` (created).
- `process/planning/2026-12-04-connection-architecture-refactor/BASELINES-2026-12-04-connection.md` is not edited; new numbers go in the integration file.

### Command exit codes

- `npm run golden-master`, `npm run gate:window-trace`, `npm run gate:host-isolation`, `npm run gate:baselines` and `npm run gates:electron` each exit 0. Run by the Supervisor, one at a time.

## observation contract

- The integration file's numbers against the stage 1 baselines.

## done criteria

Stage 3 is proved closed by the gates, not by the cards' own reports.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the prototype's measured shape and the bridge mappings.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
