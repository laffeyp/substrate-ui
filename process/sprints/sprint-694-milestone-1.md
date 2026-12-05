# Sprint 694 — milestone 1: the window opens no connection

```yaml
---
id: 694
status: pending
phase: connection refactor stage 4
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, written 2026-12-05 from sequence r8)
---
```

## scope

Run milestone 1 in full, by the Supervisor, one command at a time: every load gate in both turn modes where it has them (657, 664, 669, 670, 671, 672, 673), 668, the Golden Master, the window trace, `gates:electron`, the baselines, and the packaged commands 8 to 16 and 17a (runbook r11 chapters 5 and 5A). The tracker also wraps `window.__windowLinkObserver` (card 692's queue hook), so a request stuck in the window-link queue is named. Each load gate must also end with no request pending in card 695's tracker (`reportTracker` turns its pending list into a failing step for milestone 1; a planted hang with `LOAD_PLANT_HANG=1` must then fail every gate). Each load gate must pass and joins `gates:electron`. Card 665's inventory gains a new round with every row's owner set to the host. Write `MILESTONE1-<date>.md` beside the stage 3 record with every number against card 658's and stage 3's.

## prerequisites

- 687 to 693, 675, 695 to 707 (707 holds this card's code half: the queue hook wrap, pending fails, the load gates in the chain).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Electron and Node bridge mappings; the canonical home rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 4); `INVENTORY-2026-12-05-window-connections.md` (the rows this card moves).
- Built in stage 3: `electron/main.ts`, `electron/preload.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/pane_registry.ts`, `web/reveal.ts`.


## signal contract

### Emits

- Reads everything.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; a tag that gains its emit site leaves `unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows is unchanged; every moved request answers what it answered through Chromium.

## artifact contract

### Files created or modified

- `process/planning/2026-12-04-connection-architecture-refactor/MILESTONE1-2026-12-05.md` (created); `package.json` (the load gates join `gates:electron`); `INVENTORY-2026-12-05-window-connections-r2.md` (created).

### Command exit codes

- Each named gate exits 0; the packaged commands exit 0.

## observation contract

- The milestone record.

## done criteria

Milestone 1 is proved by the gates that failed before it.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the inventory rows and stage 3's code.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a third named where the host's side needs it).
