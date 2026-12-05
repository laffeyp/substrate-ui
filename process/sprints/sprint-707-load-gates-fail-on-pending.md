# Sprint 707 — a request left pending fails every load gate, and the load gates join the chain

```yaml
---
id: 707
status: pending
phase: connection refactor stage 4
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4; the code half of card 694, split out so the milestone run is the Supervisor's alone)
---
```

## scope

Three changes the milestone needs, all in the harness. (1) Card 695's tracker (`harness/shakeout/lib/window_load.ts` `watchClient`) also wraps `window.__windowLinkObserver` (card 692's queue hook), so a request stuck in the window-link queue before the port arrives is tracked and named. (2) `reportTracker` turns its list of requests with no answer at the gate's end into a failing step (today it only prints them); a stream a gate deliberately holds open to its end is closed by the gate or excluded by name, with the reason in the code. (3) The load gates join `gates:electron` in `package.json` at their default counts and node turns, plus window turns where the gate has the mode and passes: `gate:budget`, `gate:windows`, `gate:write-rate`, `gate:fanout`, `gate:signin-load`, `gate:controls-load`, `gate:close-cancel`, `gate:late-answer`, `gate:daemon-fetch`, `gate:daemon-events`, `gate:main-free`, `gate:drawing-free`, `gate:baselines` (if it has a pass verdict; otherwise state why it stays out). `gate:language-load` joins with `LANGUAGE_LOAD_SWITCH=off` and with the switch on.

Verifiable property: with `LOAD_PLANT_HANG=1` each load gate exits non-zero, naming the held request; without it each exits 0.

## prerequisites

- 706 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` entries for cards 692, 695, 697, 704–706; `harness/shakeout/lib/window_load.ts` whole; `web/vm/window_link.ts` (`windowLinkObserver`); each load gate; `package.json`.

## signal contract

### Emits

None.

### Invariants

- No gate's bound or other step changes.

## artifact contract

### Files created or modified

- `harness/shakeout/lib/window_load.ts`; load gates only where a deliberately held stream needs closing; `package.json`.

### Command exit codes

- Each load gate exits 0; each exits non-zero with `LOAD_PLANT_HANG=1`.

## observation contract

- A table: gate, exit without the plant, exit and named request with it.

## done criteria

A hung request cannot pass a load gate, and the load gates run with the rest.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the tracker, the hook and the gates.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
